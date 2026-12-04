// 游艺坊 FC 游戏机：JSNES 模拟器 + 游戏库（IndexedDB）+ 存档 + 键盘 / 虚拟手柄。
// ROM 只在玩家自己的设备上运行，不会上传到服务器。
import { getAudioContext } from './audio.js';

const $ = (id) => document.getElementById(id);
const FRAME_MS = 1000 / 60;
const BTN = { A: 0, B: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7 };
const KEYMAP = {
  arrowup: 'UP', w: 'UP', arrowdown: 'DOWN', s: 'DOWN', arrowleft: 'LEFT', a: 'LEFT', arrowright: 'RIGHT', d: 'RIGHT',
  j: 'B', z: 'B', k: 'A', x: 'A', enter: 'START', shift: 'SELECT',
};

// ---------- IndexedDB：游戏库与存档 ----------
let dbp = null;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('bluestone-arcade', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('roms', { keyPath: 'name' });
      r.result.createObjectStore('states');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function idb(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const listRoms = () => idb('roms', 'readonly', (s) => s.getAll());
const putRom = (r) => idb('roms', 'readwrite', (s) => s.put(r));
const delRom = (name) => idb('roms', 'readwrite', (s) => s.delete(name));
const getState = (k) => idb('states', 'readonly', (s) => s.get(k));
const putState = (k, v) => idb('states', 'readwrite', (s) => s.put(v, k));
const delState = (k) => idb('states', 'readwrite', (s) => s.delete(k));

// ---------- 懒加载第三方库 ----------
let jsnesP = null;
function loadJsnes() {
  jsnesP ||= new Promise((res, rej) => {
    if (window.jsnes) return res(window.jsnes);
    const sc = document.createElement('script');
    sc.src = '/vendor/jsnes/jsnes.min.js';
    sc.onload = () => res(window.jsnes);
    sc.onerror = () => { jsnesP = null; rej(new Error('模拟器加载失败')); };
    document.head.appendChild(sc);
  });
  return jsnesP;
}

const isNes = (u8) => u8.length > 16 && u8[0] === 0x4e && u8[1] === 0x45 && u8[2] === 0x53 && u8[3] === 0x1a;
const isZip = (u8) => u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;

async function readRomFile(file) {
  let u8 = new Uint8Array(await file.arrayBuffer());
  let name = file.name.replace(/\.(nes|zip)$/i, '');
  if (isZip(u8)) {
    const { unzipSync } = await import('/vendor/fflate/browser.js');
    const files = unzipSync(u8);
    const entry = Object.entries(files).find(([n, d]) => /\.nes$/i.test(n) && isNes(d)) || Object.entries(files).find(([, d]) => isNes(d));
    if (!entry) throw new Error('压缩包里没有找到 FC 游戏文件（.nes）');
    u8 = entry[1];
    name = entry[0].split('/').pop().replace(/\.nes$/i, '') || name;
  }
  if (!isNes(u8)) throw new Error('这不是 FC 游戏文件（需要 .nes 或包含 .nes 的 .zip）');
  return { name: name.slice(0, 60), data: u8 };
}

export function createArcade({ send, toast }) {
  const root = $('arcade');
  const cv = $('arCv');
  const g = cv.getContext('2d');
  const img = g.createImageData(256, 240);
  const buf32 = new Uint32Array(img.data.buffer);

  let nes = null, rom = null, open = false, running = false, raf = 0, last = 0, acc = 0, dirty = false;
  let muted = localStorage.getItem('arcadeSound') === 'off';
  let autosaveTimer = 0;
  const held = new Set();

  // ---------- 声音：环形缓冲 + ScriptProcessor ----------
  const RING = 8192;
  const ringL = new Float32Array(RING), ringR = new Float32Array(RING);
  let wr = 0, rd = 0, proc = null;
  const onAudioSample = (l, r) => {
    if (((wr + 1) % RING) === rd) return; // 满了就丢
    ringL[wr] = l; ringR[wr] = r; wr = (wr + 1) % RING;
  };
  function startAudio(ac) {
    if (proc || !ac) return;
    proc = ac.createScriptProcessor(2048, 0, 2);
    proc.onaudioprocess = (e) => {
      const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1);
      for (let i = 0; i < L.length; i++) {
        if (rd !== wr && running) { L[i] = muted ? 0 : ringL[rd]; R[i] = muted ? 0 : ringR[rd]; rd = (rd + 1) % RING; }
        else { L[i] = 0; R[i] = 0; }
      }
    };
    proc.connect(ac.destination);
  }
  function stopAudio() { if (proc) { proc.disconnect(); proc = null; } rd = wr = 0; }

  // ---------- 画面 ----------
  const onFrame = (buffer) => {
    for (let i = 0; i < 61440; i++) buf32[i] = 0xff000000 | buffer[i];
    dirty = true;
  };
  function fit() {
    const box = cv.parentElement.getBoundingClientRect();
    const k = Math.min(box.width / 256, box.height / 240);
    const s = k >= 2 ? Math.floor(k) : k; // 够大时用整数倍，像素更整齐
    cv.style.width = `${Math.floor(256 * s)}px`;
    cv.style.height = `${Math.floor(240 * s)}px`;
  }
  addEventListener('resize', () => open && fit());

  function msg(text, ms = 2500) {
    const m = $('arMsg');
    m.textContent = text;
    m.classList.add('show');
    clearTimeout(msg.t);
    if (ms) msg.t = setTimeout(() => m.classList.remove('show'), ms);
  }

  // ---------- 主循环（固定 60 帧） ----------
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!running || !nes) return;
    acc += Math.min(100, now - last);
    last = now;
    let n = 0;
    try {
      while (acc >= FRAME_MS && n < 3) { nes.frame(); acc -= FRAME_MS; n++; }
    } catch (e) {
      console.error(e);
      running = false;
      msg('游戏出错了，点「重开」再试一次', 0);
    }
    if (dirty) { g.putImageData(img, 0, 0); dirty = false; }
  }
  function startLoop() {
    running = true; acc = 0; last = performance.now();
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function stopLoop() {
    running = false;
    cancelAnimationFrame(raf); raf = 0;
  }

  // ---------- 按键 ----------
  function press(name, down) {
    if (!nes || BTN[name] == null) return;
    if (down) { if (held.has(name)) return; held.add(name); nes.buttonDown(1, BTN[name]); }
    else { if (!held.has(name)) return; held.delete(name); nes.buttonUp(1, BTN[name]); }
  }
  const releaseAll = () => { for (const b of [...held]) press(b, false); };

  const onKey = (e) => {
    if (!open) return;
    if (e.target?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    e.stopPropagation();
    if (k === 'escape') { if (e.type === 'keydown') close(); e.preventDefault(); return; }
    const b = KEYMAP[k];
    if (!b) return;
    e.preventDefault();
    if (e.repeat) return;
    press(b, e.type === 'keydown');
  };
  // 捕获阶段拦截，避免同时让村里的角色走动
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  addEventListener('blur', releaseAll);

  // 虚拟手柄：十字键（8 方向）
  const dpad = $('arDpad');
  let dpadId = null;
  const dirs = new Set();
  function setDirs(next) {
    for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
      if (next.has(d) && !dirs.has(d)) { press(d, true); navigator.vibrate?.(8); }
      if (!next.has(d) && dirs.has(d)) press(d, false);
    }
    dirs.clear(); for (const d of next) dirs.add(d);
    dpad.dataset.dir = [...dirs].join(' ');
  }
  function dpadMove(e) {
    const r = dpad.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const next = new Set();
    if (Math.hypot(dx, dy) > r.width * 0.12) {
      const sector = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
      // 0 右, 1 右下, 2 下, 3 左下, 4 左, 5 左上, 6 上, 7 右上
      if ([7, 0, 1].includes(sector)) next.add('RIGHT');
      if ([1, 2, 3].includes(sector)) next.add('DOWN');
      if ([3, 4, 5].includes(sector)) next.add('LEFT');
      if ([5, 6, 7].includes(sector)) next.add('UP');
    }
    setDirs(next);
  }
  dpad.addEventListener('pointerdown', (e) => { e.preventDefault(); dpadId = e.pointerId; dpad.setPointerCapture(dpadId); dpadMove(e); });
  dpad.addEventListener('pointermove', (e) => { if (e.pointerId === dpadId) dpadMove(e); });
  const dpadUp = (e) => { if (e.pointerId !== dpadId) return; dpadId = null; setDirs(new Set()); };
  dpad.addEventListener('pointerup', dpadUp);
  dpad.addEventListener('pointercancel', dpadUp);

  // 虚拟手柄：A / B / START / SELECT
  for (const el of root.querySelectorAll('[data-btn]')) {
    const b = el.dataset.btn;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('on'); press(b, true); navigator.vibrate?.(8); });
    const up = () => { el.classList.remove('on'); press(b, false); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- 游戏库 ----------
  async function showLibrary() {
    releaseAll();
    running = false;
    const panel = $('arLibPanel');
    const list = $('arList');
    list.replaceChildren();
    let roms = [];
    try { roms = (await listRoms()).sort((a, b) => (b.played || b.added) - (a.played || a.added)); } catch (e) { console.warn(e); }
    if (!roms.length) {
      const p = document.createElement('p');
      p.className = 'ar-empty';
      p.textContent = '机子里还没有卡带。点上面的按钮，从手机或电脑里选一个 .nes / .zip 文件。';
      list.appendChild(p);
    }
    for (const r of roms) {
      const row = document.createElement('div');
      row.className = 'ar-rom';
      const name = document.createElement('span');
      name.textContent = r.name;
      const play = document.createElement('button');
      play.textContent = '▶ 开始';
      play.onclick = () => start(r);
      const del = document.createElement('button');
      del.textContent = '🗑';
      del.title = '从机子里移除';
      del.onclick = async () => {
        if (!confirm(`移除「${r.name}」和它的存档？`)) return;
        await delRom(r.name); await delState(r.name + ':auto'); await delState(r.name + ':1');
        if (rom?.name === r.name) { rom = null; nes = null; g.clearRect(0, 0, 256, 240); }
        showLibrary();
      };
      row.append(name, play, del);
      list.appendChild(row);
    }
    $('arBack').classList.toggle('hidden', !rom);
    panel.classList.remove('hidden');
  }
  function hideLibrary() { $('arLibPanel').classList.add('hidden'); }

  $('arPick').onclick = () => $('arFile').click();
  $('arFile').onchange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return msg('文件太大了，FC 游戏一般不到 1MB');
    try {
      const r = await readRomFile(file);
      r.added = Date.now();
      await putRom(r);
      navigator.storage?.persist?.();
      start(r);
    } catch (err) {
      msg(err.message, 4000);
    }
  };
  $('arBack').onclick = () => { hideLibrary(); if (rom) startLoop(); };

  // ---------- 开始 / 存读档 ----------
  async function start(r) {
    msg('卡带读取中…', 0);
    let jsnes;
    try { jsnes = await loadJsnes(); } catch (e) { return msg(e.message, 4000); }
    const ac = getAudioContext();
    try {
      if (rom && rom.name !== r.name) await autosave();
      nes = new jsnes.NES({ onFrame, onAudioSample, sampleRate: ac?.sampleRate || 48000 });
      nes.loadROM(r.data);
    } catch (e) {
      console.error(e);
      nes = null; rom = null;
      return msg('这个游戏暂时不支持（卡带芯片类型太新或文件损坏）', 5000);
    }
    rom = r;
    $('arTitle').textContent = r.name;
    hideLibrary();
    try {
      const st = await getState(r.name + ':auto');
      if (st) { nes.fromJSON(st); msg('已接着上次的进度'); } else msg('开始！');
    } catch { msg('开始！'); }
    putRom({ ...r, played: Date.now() }).catch(() => {});
    startAudio(ac);
    startLoop();
    send({ t: 'status', s: 'game' });
    clearInterval(autosaveTimer);
    autosaveTimer = setInterval(autosave, 30000);
  }

  async function autosave() {
    if (!nes || !rom) return;
    try { await putState(rom.name + ':auto', nes.toJSON()); } catch (e) { console.warn('autosave', e); }
  }

  $('arSave').onclick = async () => {
    if (!nes || !rom) return;
    try { await putState(rom.name + ':1', nes.toJSON()); msg('💾 已存档'); } catch { msg('存档失败（存储空间不足？）'); }
  };
  $('arLoad').onclick = async () => {
    if (!nes || !rom) return;
    const st = await getState(rom.name + ':1').catch(() => null);
    if (!st) return msg('还没有存档');
    try { nes.fromJSON(st); msg('📥 已读档'); } catch { msg('读档失败'); }
  };
  $('arReset').onclick = async () => {
    if (!nes || !rom) return;
    if (!confirm('从头开始？自动保存的进度会被清掉（手动存档保留）。')) return;
    nes.reset();
    await delState(rom.name + ':auto').catch(() => {});
    running = true;
    msg('重新开始');
  };
  const soundIcon = () => { $('arSound').textContent = muted ? '🔇' : '🔊'; };
  $('arSound').onclick = () => {
    muted = !muted;
    localStorage.setItem('arcadeSound', muted ? 'off' : 'on');
    soundIcon();
    msg(muted ? '已静音' : '已开声音（iPhone 请确认侧边静音键没开）');
  };
  soundIcon();
  $('arLib').onclick = showLibrary;
  $('arClose').onclick = () => close();

  document.addEventListener('visibilitychange', () => {
    if (!open) return;
    if (document.hidden) { autosave(); running = false; releaseAll(); }
    else if (rom && $('arLibPanel').classList.contains('hidden')) startLoop();
  });

  // ---------- 打开 / 关闭 ----------
  function openArcade() {
    if (open) return;
    open = true;
    root.classList.remove('hidden');
    document.body.classList.add('arcading');
    fit();
    requestAnimationFrame(fit);
    if (rom && nes) {
      hideLibrary();
      startAudio(getAudioContext());
      startLoop();
      send({ t: 'status', s: 'game' });
      msg('继续！');
    } else showLibrary();
  }

  async function close() {
    if (!open) return;
    open = false;
    releaseAll();
    setDirs(new Set());
    stopLoop();
    stopAudio();
    clearInterval(autosaveTimer);
    root.classList.add('hidden');
    document.body.classList.remove('arcading');
    send({ t: 'status', s: '' });
    await autosave();
    if (rom) toast('进度已自动保存，下次回来接着玩');
  }

  return { open: openArcade, close, isOpen: () => open };
}
