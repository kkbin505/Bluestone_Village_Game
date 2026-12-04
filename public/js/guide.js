// 新手引导 + 村庄地图 + 指路（地上的金色光点会绕开河和房子，带你走到目的地）
import { map, TILE, W, H, SPOTS, SPAWN } from '/shared/map.js';
import { npcById } from '/shared/npcs.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const at = ([tx, ty]) => ({ x: tx * TILE + 8, y: ty * TILE + 8 });

export const PLACES = [
  { id: 'tea', icon: '🍵', name: '茶馆', tip: '喝茶、猜拳、掷骰子', ...at(SPOTS.tea) },
  { id: 'plaza', icon: '🌳', name: '老槐树广场', tip: '柯基黄豆在这儿跑', ...at([30, 19]) },
  { id: 'doc', icon: '🌿', name: '药铺', tip: '何郎中', ...at(SPOTS.doc) },
  { id: 'school', icon: '📖', name: '私塾', tip: '白先生，可借书', ...at(SPOTS.teacher) },
  { id: 'bamboo', icon: '🎋', name: '竹林', tip: '河东边，很安静', ...at([54, 8]) },
  { id: 'pond', icon: '🪷', name: '荷塘', tip: '塘边有长椅', ...at([53, 26]) },
  { id: 'farm', icon: '🥬', name: '菜园', tip: '种菜、浇水、收菜', ...at([8, 34]) },
  { id: 'gate', icon: '⛩️', name: '村口', tip: '牌坊和村碑', x: SPAWN.x, y: SPAWN.y },
  { id: 'arcade', icon: '🎮', name: '游艺坊', tip: '玩 FC 游戏机', ...at(SPOTS.arcade) },
  { id: 'fishpond', icon: '🎣', name: '鱼塘', tip: '钓鱼，鱼卖给汉堡铺', x: 16 * TILE + 8, y: 50 * TILE + 8 },
  { id: 'burger', icon: '🍔', name: '汉堡铺', tip: '1 金穗一个汉堡', ...at([SPOTS.burger[0], SPOTS.burger[1] + 1]) },
  { id: 'cliff', icon: '🌅', name: '观日崖', tip: '坐下看海上落日', ...at([11, 55]) },
  { id: 'pier', icon: '⚓', name: '栈桥', tip: '走到头看海', ...at([36, 58]) },
];

// —— 寻路：从目的地向外做一次广度优先，得到每格到目的地的步数 ——
const free = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < H && !map.solid[ty][tx];
function nearestFree(tx, ty) {
  for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(tx + dx, ty + dy)) return [tx + dx, ty + dy];
  }
  return [tx, ty];
}
function distField(x, y) {
  const d = new Int16Array(W * H).fill(-1);
  const [sx, sy] = nearestFree(Math.floor(x / TILE), Math.floor(y / TILE));
  const q = [sx, sy];
  d[sy * W + sx] = 0;
  for (let i = 0; i < q.length; i += 2) {
    const cx = q[i], cy = q[i + 1], nd = d[cy * W + cx] + 1;
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + ax, ny = cy + ay;
      if (free(nx, ny) && d[ny * W + nx] < 0) { d[ny * W + nx] = nd; q.push(nx, ny); }
    }
  }
  return d;
}
function pathFrom(d, px, py, max = 14) {
  let [tx, ty] = nearestFree(Math.floor(px / TILE), Math.floor((py - 3) / TILE));
  const out = [];
  if (d[ty * W + tx] < 0) return out;
  for (let i = 0; i < max && d[ty * W + tx] > 0; i++) {
    let best = null;
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = tx + ax, ny = ty + ay;
      if (free(nx, ny) && d[ny * W + nx] >= 0 && d[ny * W + nx] < d[ty * W + tx]) { best = [nx, ny]; break; }
    }
    if (!best) break;
    [tx, ty] = best;
    out.push([tx * TILE + 8, ty * TILE + 8]);
  }
  return out;
}

// 地图底图：地面缩小后，把房子和树画成色块。sc = 每格多少像素
export function drawMapBase(g, groundCanvas, sc) {
  g.imageSmoothingEnabled = true;
  g.drawImage(groundCanvas, 0, 0, W * sc, H * sc);
  for (const o of map.objects) {
    if (o.kind === 'house') { g.fillStyle = '#8a4a34'; g.fillRect(o.tx * sc, (o.ty - 1) * sc, o.tw * sc, (o.th + 1) * sc); }
    else if (['tree', 'bamboo', 'pine', 'bigtree'].includes(o.kind)) { g.fillStyle = 'rgba(40,90,45,.75)'; g.fillRect(o.tx * sc, o.ty * sc, o.tw * sc, o.th * sc); }
  }
}

export function createGuide({ S, send, toast, groundCanvas, isBusy }) {
  const touch = () => document.body.classList.contains('touch');

  // ---------- 指路 ----------
  let lastPath = 0;
  function goTo(place, quiet) {
    S.nav = { name: place.name, x: place.x, y: place.y, dist: distField(place.x, place.y), path: [] };
    lastPath = 0;
    $('navChip').textContent = `🧭 ${place.name} ✕`;
    $('navChip').classList.remove('hidden');
    if (!quiet) toast(`🧭 跟着地上的金色光点走，就能到${place.name}`);
  }
  function stopNav() {
    S.nav = null;
    $('navChip').classList.add('hidden');
  }
  $('navChip').onclick = stopNav;

  // ---------- 地图 ----------
  const SC = 4; // 小地图：每格 4 像素
  function openMap() {
    if (isBusy()) return;
    const box = $('mapPanel');
    box.replaceChildren();
    const inner = el('div', 'mapcard');
    inner.appendChild(el('h3', '', '青石村地图'));
    inner.appendChild(el('div', 'maphint', '点一个地方，地上会出现金色光点带你过去'));
    const body = el('div', 'mapbody');
    const cv = el('canvas');
    cv.width = W * SC; cv.height = H * SC;
    const g = cv.getContext('2d');
    drawMapBase(g, groundCanvas, SC);
    const k = SC / TILE;
    for (const p of S.others.values()) { g.fillStyle = '#fff'; g.fillRect(p.x * k - 2, p.y * k - 2, 4, 4); }
    g.font = '15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of PLACES) {
      g.fillStyle = 'rgba(30,22,14,.75)'; g.beginPath(); g.arc(p.x * k, p.y * k, 11, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.fillText(p.icon, p.x * k, p.y * k + 1);
    }
    g.fillStyle = '#ff4d3a'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(S.me.x * k, S.me.y * k, 5, 0, 7); g.fill(); g.stroke();
    const pick = (p) => { closeMap(); goTo(p); event('nav'); };
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width * cv.width / k, my = (e.clientY - r.top) / r.height * cv.height / k;
      let best = null, bd = 60;
      for (const p of PLACES) { const d = Math.hypot(p.x - mx, p.y - my); if (d < bd) { bd = d; best = p; } }
      if (best) pick(best);
    };
    body.appendChild(cv);
    const list = el('div', 'maplist');
    for (const p of PLACES) {
      const b = el('button');
      b.append(el('b', '', `${p.icon} ${p.name}`), el('span', '', p.tip));
      b.onclick = () => pick(p);
      list.appendChild(b);
    }
    body.appendChild(list);
    inner.appendChild(body);
    inner.appendChild(el('div', 'maphint', '🔴 是你，白点是其他村民'));
    const x = el('button', 'x', '✕'); x.onclick = closeMap;
    inner.appendChild(x);
    box.appendChild(inner);
    box.classList.remove('hidden');
  }
  function closeMap() { $('mapPanel').classList.add('hidden'); }
  const mapOpen = () => !$('mapPanel').classList.contains('hidden');
  $('mapPanel').addEventListener('click', (e) => { if (e.target.id === 'mapPanel') closeMap(); });
  addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.key.toLowerCase() === 'm') (mapOpen() ? closeMap() : openMap());
  });

  // ---------- 新手引导：四步，一分钟 ----------
  const story = npcById.story;
  const STEPS = [
    { text: () => (touch() ? '拖动左下角的摇杆，走几步' : '按方向键或 WASD，走几步'), pulse: 'stick' },
    { text: () => `跟着金色光点，去和${story.name}说说话（走近后按${touch() ? '「对话」' : '空格'}）`, pulse: 'btnA', start: () => goTo({ name: story.name, x: story.x, y: story.y }, true) },
    { text: () => '点 😊，发个表情跟大家打招呼', pulse: 'btnEmote' },
    { text: () => `点右上角的小地图${touch() ? '' : '（或按 M）'}打开大地图，选一个想去的地方`, pulse: 'minimap' },
  ];
  let step = -1, walked = 0, lastPos = null;
  function show() {
    for (const id of ['stick', 'btnA', 'btnEmote', 'minimap']) $(id).classList.remove('pulse');
    if (step < 0 || step >= STEPS.length) { $('guide').classList.add('hidden'); return; }
    const s = STEPS[step];
    $('guideStep').textContent = `新手引导 ${step + 1}/${STEPS.length}`;
    $('guideText').textContent = s.text();
    $('guide').classList.remove('hidden');
    $(s.pulse).classList.add('pulse');
  }
  function next() {
    step++;
    if (step >= STEPS.length) return finish(true);
    STEPS[step].start?.();
    show();
  }
  function finish(done) {
    step = -1;
    show();
    if (S.me.flags.guide_done) return;
    S.me.flags.guide_done = true;
    send({ t: 'flag', key: 'guide_done' });
    if (done) toast('🎉 都学会了！你已经是青石村的村民了。跟着光点去逛逛吧', 5000);
    else stopNav();
  }
  $('guideSkip').onclick = () => finish(false);
  function start() {
    if (S.me.flags.guide_done || step >= 0) return;
    step = 0; walked = 0; lastPos = null;
    show();
  }
  // 外部事件：'talk' 打开了对话，'emote' 发了表情，'nav' 在地图上选了地方
  function event(name) {
    if (step === 1 && name === 'talk') { stopNav(); next(); }
    else if (step === 2 && name === 'emote') next();
    else if (step === 3 && name === 'nav') next();
  }

  function update(now) {
    const me = S.me;
    if (step === 0) {
      if (lastPos) walked += Math.hypot(me.x - lastPos.x, me.y - lastPos.y);
      lastPos = { x: me.x, y: me.y };
      if (walked > 40) next();
    }
    const nav = S.nav;
    if (!nav) return;
    if (Math.hypot(nav.x - me.x, nav.y - me.y) < 30) {
      if (step !== 1) toast(`📍 到了：${nav.name}`);
      if (step !== 1) stopNav();
      else nav.path = [];
      return;
    }
    if (now - lastPath > 200) { lastPath = now; nav.path = pathFrom(nav.dist, me.x, me.y); }
  }

  return { start, event, update, openMap, closeMap, mapOpen, goTo, stopNav };
}
