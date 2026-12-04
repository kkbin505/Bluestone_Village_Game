// 游戏主循环：状态、移动、联网消息、交互
import { isBlocked, map, seatById, TILE } from '/shared/map.js';
import { NPCS, kidPos, dogPos } from '/shared/npcs.js';
import { CROPS, stage, isRipe, dayKey, fmtHour } from '/shared/farm.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createNet } from './net.js';
import { createUI } from './ui.js';
import { createVista } from './vista.js';
import { unlockAudio, playBark, playCoin, playChomp, playPlop, playSplash } from './audio.js';
import { HERBS, HERB_REACH } from '/shared/forage.js';
import { CUR_ICON, money } from '/shared/shop.js';
import { createArcade } from './arcade.js';
import { createGuide } from './guide.js';
import { createMinimap } from './minimap.js';
import { createReader } from './reader.js';

const $ = (id) => document.getElementById(id);
const SPEED = 64;

const S = {
  me: null, others: new Map(), npcs: [], seats: new Map(),
  bubbles: new Map(), emoteFx: new Map(), farm: null, farmFx: new Map(), timeOffset: 0, ai: false, emotes: [], target: null, whisperTo: null,
};
const params = new URLSearchParams(location.search);
if (params.has('night')) S.forceNight = 0.55;
if (params.has('day')) S.forceNight = 0;
if (params.has('debug')) window.__S = S; // 调试用

const renderer = createRenderer($('cv'));
const net = createNet(onMsg, onStatus);
const send = net.send;
const ui = createUI({ S, send, onFx: (fx) => { if (fx === 'bark') dogBark(); }, onLibrary: () => reader.open() });
const reader = createReader({ S, send, toast: (t) => ui.toast(t) });
const vista = createVista($('vistaCv'), S);
const arcade = createArcade({ send, toast: ui.toast });
const guide = createGuide({ S, send, toast: ui.toast, groundCanvas: renderer.groundCanvas, isBusy: () => arcade.isOpen() || vista.isOpen() || reader.isOpen() });
const minimap = createMinimap({ S, groundCanvas: renderer.groundCanvas, onOpen: () => guide.openMap() });
const input = createInput({ onAction: interact, onChat: () => { if (!reader.isOpen()) ui.openChat(); }, onEscape: (typing) => { ui.closeAll(); if (!typing) reader.close(); guide.closeMap(); if (!typing) leaveVista(); } });
addEventListener('pointerdown', unlockAudio);
addEventListener('keydown', unlockAudio);
if (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) document.body.classList.add('touch');
// iOS Safari 不理会 user-scalable=no：一手按方向键、一手按 A/B 会被当成两指捏合，快速连点按钮会被当成双击放大，
// 画面就突然放大，要转一下屏才恢复。这里把缩放手势都拦下来。
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
let lastTap = 0;
document.addEventListener('touchend', (e) => { // 只拦手柄和画面上的连点（这些按键用 pointer 事件，不靠 click）
  if (!e.target.closest?.('.ar-pad, .ar-screen canvas, #stick')) return;
  const now = e.timeStamp;
  if (now - lastTap < 400) e.preventDefault();
  lastTap = now;
}, { passive: false });

let started = false;
function onStatus(s) {
  const m = { online: '', offline: '连接中断，正在重连…', kicked: '你已被移出村子', replaced: '你的账号在别处登录了' }[s];
  $('netStatus').textContent = m;
  $('netStatus').classList.toggle('show', !!m);
}

function setPerson(p) {
  p.phase = Math.random() * 1000;
  p.tx = p.x; p.ty = p.y;
  S.others.set(p.id, p);
}

function onMsg(m) {
  switch (m.t) {
    case 'welcome': {
      S.timeOffset = m.time - Date.now();
      S.ai = m.ai; S.emotes = m.emotes; S.farm = m.farm;
      S.herbs = m.herbs || {}; S.fishers = new Map(m.fishing || []); S.fishing = null;
      S.me = { ...m.you, moving: false, seat: null };
      S.others.clear(); S.seats.clear();
      for (const p of m.players) { setPerson(p); if (p.seat) S.seats.set(p.seat, p.id); }
      $('meBtn').textContent = S.me.name;
      $('adminBtn').classList.toggle('hidden', !m.mayor);
      updateCount();
      if (!started) {
        started = true;
        ui.log([[`欢迎来到青石村，${S.me.name}！走近村民按「交互」可以对话，点别人可以打招呼。`]], 'sys');
        requestAnimationFrame(frame);
        guide.start();
      }
      break;
    }
    case 'join':
      setPerson(m.p); updateCount();
      ui.log([[`${m.p.name} 来到了青石村`]], 'sys');
      break;
    case 'leave': {
      const p = S.others.get(m.id);
      if (!p) break;
      if (p.seat) S.seats.delete(p.seat);
      S.others.delete(m.id); updateCount();
      ui.log([[`${p.name} 离开了`]], 'sys');
      ui.refreshGame();
      break;
    }
    case 'state':
      for (const [id, x, y, dir, mv] of m.ps) {
        const p = S.others.get(id);
        if (!p) continue;
        p.fx = p.x; p.fy = p.y; p.t0 = performance.now();
        p.tx = x; p.ty = y; p.dir = dir; p.moving = !!mv;
      }
      break;
    case 'correct':
      S.me.x = m.x; S.me.y = m.y;
      break;
    case 'chat':
      S.bubbles.set(m.id, { text: m.text, until: performance.now() + 5000 + m.text.length * 120 });
      ui.log([[m.scope === 'all' ? '[全村] ' : '', 'tag'], [m.name + '：', 'name'], [m.text]], m.scope);
      break;
    case 'history': { // 见面时回放两人之间的旧对话
      const when = (ts) => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      ui.log([[`—— 与 ${m.with.name} 的聊天记录 ——`]], 'sys hist');
      for (const e of m.items) {
        const who = e.scope === 'whisper' ? (e.mine ? `你对 ${m.with.name} 说：` : `${e.name} 对你说：`) : `${e.mine ? '你' : e.name}：`;
        ui.log([[when(e.ts) + ' ', 'time'], [e.scope === 'whisper' ? '[私聊] ' : '', 'tag'], [who, 'name'], [e.text]], 'hist' + (e.scope === 'whisper' ? ' whisper' : ''));
      }
      break;
    }
    case 'whisper': {
      const out = m.from === S.me.id;
      ui.log([['[私聊] ', 'tag'], [out ? `你对 ${m.toName} 说：` : `${m.fromName} 对你说：`, 'name'], [m.text]], 'whisper');
      if (!out) ui.toast(`💌 ${m.fromName}：${m.text}`, 4000);
      break;
    }
    case 'emote':
      S.emoteFx.set(m.id, { e: m.e, start: performance.now(), until: performance.now() + 2500 });
      if (m.id === S.me.id) guide.event('emote');
      break;
    case 'seat': {
      const p = m.id === S.me.id ? S.me : S.others.get(m.id);
      if (!p) break;
      if (p.seat) S.seats.delete(p.seat);
      p.seat = m.seat;
      if (m.seat) S.seats.set(m.seat, m.id);
      p.x = p.tx = m.x; p.y = p.ty = m.y; p.dir = m.dir; p.moving = false; p.t0 = 0; p.vx = p.vy = 0;
      ui.refreshGame();
      if (p === S.me && m.seat && seatById[m.seat]?.view) vista.open();
      if (p === S.me && !m.seat) vista.close();
      break;
    }
    case 'profile': {
      const p = m.id === S.me.id ? S.me : S.others.get(m.id);
      if (p) { p.sign = m.sign; p.stats = m.stats; p.harvest = m.harvest; p.burgers = m.burgers; p.caught = m.caught; }
      break;
    }
    case 'status': {
      const p = m.id === S.me.id ? S.me : S.others.get(m.id);
      if (!p) break;
      if (m.s === 'game' && p !== S.me && p.status !== 'game') ui.log([[`🎮 ${p.name} 在游艺坊玩起了游戏机`]], 'sys');
      p.status = m.s;
      break;
    }
    case 'farm_plot':
      if (m.plot) S.farm.plots[m.id] = m.plot; else delete S.farm.plots[m.id];
      if (m.fx === 'water') S.farmFx.set(m.id, { start: performance.now() });
      if (m.fx === 'water' && m.by !== S.me.id) S.emoteFx.set(m.by, { e: '💧', start: performance.now(), until: performance.now() + 1500 });
      break;
    case 'farm_auto':
      S.farm.autoDay = m.autoDay; S.farm.autoAt = m.autoAt;
      ui.log([[`💧 ${fmtHour(S.farm.waterHour)}到了，竹管开闸，给整片菜园浇了一遍水`]], 'sys');
      break;
    case 'farm_log': ui.log([[m.text]], 'sys'); break;
    case 'ai': ui.aiReply(m); break;
    case 'lib': case 'book': case 'book_notes': case 'book_ask': reader.onMsg(m); break;
    case 'coins': // 金穗到账：每天第一次进游戏、收菜
      S.me.coins = m.coins;
      playCoin();
      if (m.why === 'daily') ui.toast(`${CUR_ICON} 今日进村礼：+${money(m.gained)}（现在有 ${money(m.coins)}）`, 4000);
      break;
    case 'bag': S.me.bag = m.bag; break;
    case 'herb':
      if (m.herb) S.herbs[m.id] = m.herb;
      else delete S.herbs[m.id];
      break;
    case 'fishing': // 谁在钓鱼（画别人的鱼竿用）
      if (m.id === S.me.id) break;
      if (m.spot) S.fishers.set(m.id, m.spot); else S.fishers.delete(m.id);
      break;
    case 'fish_bite':
      if (!S.fishing) break;
      S.fishing.bite = performance.now();
      S.emoteFx.set(S.me.id, { e: '❗', start: performance.now(), until: performance.now() + 1600 });
      playPlop();
      navigator.vibrate?.(120);
      break;
    case 'fish_res':
      S.fishing = null;
      if (m.ok) playSplash(0.6);
      ui.toast(m.text, 3500);
      break;
    case 'shop':
      if (m.ate) playChomp();
      ui.shopReply(m);
      break;
    case 'game': ui.onGame(m); break;
    case 'game_public':
      ui.log([[`🍵 ${m.text}`]], 'sys');
      if (m.winner) S.bubbles.set(m.winner, { text: '🏆 胜！', until: performance.now() + 3000 });
      break;
    case 'kicked': ui.toast(m.reason, 10000); break;
    case 'sys': ui.toast(m.text); break;
  }
}

function updateCount() { $('onlineCount').textContent = `在线 ${S.others.size + 1}`; }

// ---------- 交互 ----------
function findTarget() {
  const me = S.me;
  if (me.seat) return null;
  let best = null, bestD = Infinity;
  const consider = (kind, ref, x, y, range, bias = 0) => {
    const d = Math.hypot(x - me.x, y - me.y);
    if (d <= range && d + bias < bestD) { best = { kind, ref, x, y }; bestD = d + bias; }
  };
  for (const n of S.npcs) consider('npc', n.npc, n.x, n.y, 28, -6);
  for (const ex of map.examines) consider('examine', ex, ex.x, ex.y, 26);
  for (const a of map.arcades) consider('arcade', { ...a, name: '游戏机' }, a.x, a.y, 20, -4);
  for (const s of map.seats) if (!S.seats.has(s.id)) consider('seat', s, s.x, s.y, 22, 4);
  for (const [id, h] of Object.entries(S.herbs || {})) consider('herb', { id, ...h, name: HERBS[h.kind].name }, h.tx * TILE + 8, h.ty * TILE + 12, HERB_REACH - 4, -8);
  for (const f of map.fishing) if (![...S.fishers.values()].includes(f.id)) consider('fish', { ...f, name: '鱼塘' }, f.x, f.y, 18, -2);
  for (const p of S.others.values()) consider('player', p, p.x, p.y, 24, 2);
  // 菜畦：优先选面朝的那一格（站在田垄上时上下两排一样近）
  const [fx, fy] = [[0, 1], [-1, 0], [1, 0], [0, -1]][me.dir] || [0, 1];
  for (const spot of map.farm) {
    const dx = spot.x - me.x, dy = spot.y - me.y, d = Math.hypot(dx, dy) || 1;
    consider('plot', spot, spot.x, spot.y, 26, -10 * (dx * fx + dy * fy) / d);
  }
  return best;
}

const ACTION_LABEL = { npc: '对话', examine: '查看', seat: '坐下', player: '招呼', arcade: '玩游戏', herb: '采药', fish: '钓鱼' };
const actionLabel = (t) => (t.kind === 'plot' ? plotAction(t.ref) : t.kind === 'examine' && t.ref.vista ? '眺望' : t.kind === 'seat' && t.ref.view ? '看海' : ACTION_LABEL[t.kind]);
const serverTime = () => Date.now() + S.timeOffset;
function plotAction(spot) {
  const pl = S.farm?.plots[spot.id], now = serverTime();
  if (!pl) return '种菜';
  if (isRipe(pl, now, S.farm.grow)) return '采摘';
  return pl.hand?.includes(dayKey(now)) ? '看看' : '浇水';
}
function plotName(spot) {
  const pl = S.farm?.plots[spot.id];
  if (!pl) return '空菜畦';
  const ripe = stage(pl, serverTime(), S.farm.grow) === 3 ? '（熟了）' : '';
  return `${pl.owner === S.me.id ? '我' : pl.ownerName}的${CROPS[pl.crop].name}${ripe}`;
}
const seatName = (s) => (s.table ? '茶桌' : s.view ? '观日长椅' : '长椅');

function leaveVista() {
  if (!vista.isOpen()) return;
  vista.close();
  if (S.me.seat) standUp();
}

function interact() {
  if (!S.me || arcade.isOpen() || guide.mapOpen() || reader.isOpen()) return;
  if (ui.dialogOpen()) return ui.advance();
  if (vista.isOpen()) return leaveVista();
  if (S.me.seat) return standUp();
  if (S.fishing) return send({ t: 'fish_hook' }); // 钓鱼时按交互 = 收竿
  const t = S.target;
  if (!t) return;
  if (t.kind === 'npc') ui.openDialog(t.ref);
  else if (t.kind === 'examine' && t.ref.vista) vista.open();
  else if (t.kind === 'arcade') arcade.open();
  else if (t.kind === 'examine') ui.openExamine(t.ref);
  else if (t.kind === 'seat') send({ t: 'sit', seat: t.ref.id });
  else if (t.kind === 'player') ui.openPlayerMenu(t.ref);
  else if (t.kind === 'plot') ui.openPlot(t.ref);
  else if (t.kind === 'herb') send({ t: 'herb_pick', id: t.ref.id });
  else if (t.kind === 'fish') {
    S.me.dir = t.ref.dir;
    S.fishing = { spot: t.ref, bite: 0 };
    send({ t: 'move', x: Math.round(S.me.x * 10) / 10, y: Math.round(S.me.y * 10) / 10, dir: S.me.dir, moving: false });
    send({ t: 'fish_cast', spot: t.ref.id });
    playSplash(0.25);
    ui.toast('🎣 抛竿了。浮漂一沉、头顶冒出 ❗ 就赶紧收竿！', 3000);
  }
}
$('btnA').onclick = interact;

function standUp() {
  if (!S.me.seat) return;
  S.seats.delete(S.me.seat);
  S.me.seat = null;
  send({ t: 'stand' });
  ui.refreshGame();
}

// 点击/轻触角色
$('cv').addEventListener('click', (e) => {
  if (!S.me) return;
  const [wx, wy] = renderer.toWorld(e.clientX, e.clientY);
  const hit = (p) => wx >= p.x - 8 && wx <= p.x + 8 && wy >= p.y - 24 && wy <= p.y + 2;
  for (const p of S.others.values()) if (hit(p)) return ui.openPlayerMenu(p);
  if (hit(S.me)) return ui.openCard(S.me);
  for (const n of S.npcs) {
    if (!hit(n)) continue;
    if (Math.hypot(n.x - S.me.x, n.y - S.me.y) < 48) ui.openDialog(n.npc);
    else ui.toast(`走近些再和${n.npc.name}说话吧`);
    return;
  }
});

// ---------- 柯基黄豆 ----------
const dogNear = new Set();
let lastBark = -1e9;
function dogBark() {
  const now = performance.now();
  lastBark = now;
  S.dogBarkAt = now;
  S.bubbles.set('npc:dog', { text: '汪！汪！', until: now + 1800 });
  const dog = S.npcs.find((n) => n.npc.kind === 'dog');
  const dist = dog && S.me ? Math.hypot(S.me.x - dog.x, S.me.y - dog.y) : 999;
  if (!vista.isOpen() && !arcade.isOpen()) playBark(1 - dist / 240); // 离得越远声音越小
}

// ---------- 主循环 ----------
let last = performance.now(), lastSend = 0, sentMoving = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt, now);
  if (arcade.isOpen()) { /* 游戏机全屏时不画村子，省电 */ }
  else if (vista.isOpen()) vista.draw(now);
  else renderer.draw(S, now);
  requestAnimationFrame(frame);
}

function update(dt, now) {
  const me = S.me;
  const [vx, vy] = ui.busy() || reader.isOpen() || vista.isOpen() || arcade.isOpen() || guide.mapOpen() ? [0, 0] : input.vector();
  const want = !!(vx || vy);
  if (want && me.seat) standUp();
  if (want && S.fishing) { S.fishing = null; send({ t: 'fish_cancel' }); } // 走开就收竿
  if (!me.seat) {
    // 起步和停步都有一小段缓冲，不是一下子全速、一下子定住
    const a = Math.min(1, dt * (want ? 16 : 24));
    me.vx = (me.vx || 0) + (vx * SPEED - (me.vx || 0)) * a;
    me.vy = (me.vy || 0) + (vy * SPEED - (me.vy || 0)) * a;
    if (!want && Math.hypot(me.vx, me.vy) < 8) me.vx = me.vy = 0;
    const moving = !!(me.vx || me.vy);
    let moved = 0;
    if (moving) {
      const ox = me.x, oy = me.y;
      const nx = me.x + me.vx * dt, ny = me.y + me.vy * dt;
      if (!isBlocked(nx, me.y)) me.x = nx;
      if (!isBlocked(me.x, ny)) me.y = ny;
      moved = Math.hypot(me.x - ox, me.y - oy);
      if (want) {
        // 斜着走时偏向当前朝向，免得左右和上下来回抖
        const horiz = me.dir === 1 || me.dir === 2;
        const h = Math.abs(vx) * (horiz ? 1.3 : 1) > Math.abs(vy) * (horiz ? 1 : 1.3);
        me.dir = h ? (vx < 0 ? 1 : 2) : (vy < 0 ? 3 : 0);
      }
    }
    me.walking = moved > 0.01;
    me.step = me.walking ? (me.step || 0) + moved : 0;
    me.moving = moving;
    if ((moving && now - lastSend > 100) || moving !== sentMoving) {
      send({ t: 'move', x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, dir: me.dir, moving });
      lastSend = now; sentMoving = moving;
    }
  }
  // 远端玩家平滑插值
  // 每 100ms 收到一次位置：从当前位置匀速走到新位置，而不是先快后慢地一顿一顿
  for (const p of S.others.values()) {
    const ox = p.x, oy = p.y;
    const k = Math.min(1, (now - (p.t0 || 0)) / 115);
    if (k >= 1 || Math.hypot(p.tx - p.x, p.ty - p.y) > 120) { p.x = p.tx; p.y = p.ty; }
    else { p.x = p.fx + (p.tx - p.fx) * k; p.y = p.fy + (p.ty - p.fy) * k; }
    const moved = Math.hypot(p.x - ox, p.y - oy);
    if (moved > 0.01 && moved < 40) { p.lastMove = now; p.step = (p.step || 0) + moved; }
    p.walking = now - (p.lastMove || -1e9) < 150;
    if (!p.walking) p.step = 0;
  }
  // NPC
  const serverNow = Date.now() + S.timeOffset;
  S.npcs = NPCS.map((npc) => {
    let s;
    if (npc.kind === 'dog') s = dogPos(serverNow);
    else if (npc.posFor) s = { ...npc.posFor(me.flags), dir: 0, moving: false };
    else if (npc.path) s = kidPos(npc, serverNow);
    else s = { x: npc.x, y: npc.y, dir: npc.dir, moving: false };
    // 玩家靠近时转身看向玩家
    if (!s.moving && npc.kind !== 'cat') {
      const dx = me.x - s.x, dy = me.y - s.y;
      if (Math.hypot(dx, dy) < 40) {
        if (npc.kind === 'dog') { s.dir = dx < 0 ? 1 : 2; s.sit = false; }
        else s.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
      }
    }
    return { npc, ...s };
  });
  // 黄豆：有人靠近就叫两声
  const dog = S.npcs.find((n) => n.npc.kind === 'dog');
  if (dog) {
    for (const p of [me, ...S.others.values()]) {
      const d = Math.hypot(p.x - dog.x, p.y - dog.y);
      if (d < 40 && !dogNear.has(p.id)) {
        dogNear.add(p.id);
        if (now - lastBark > 4000) dogBark();
      } else if (d > 60) dogNear.delete(p.id);
    }
  }

  if (ui.dialogOpen()) guide.event('talk');
  guide.update(now);
  minimap.update(now);

  // 交互目标
  S.target = ui.dialogOpen() || S.fishing ? null : findTarget();
  const label = S.fishing ? (S.fishing.bite && now - S.fishing.bite < 1600 ? '收竿！' : '收竿') : vista.isOpen() ? (me.seat ? '起身' : '返回') : me.seat ? '起身' : S.target ? actionLabel(S.target) : '交互';
  if ($('btnA').textContent !== label) $('btnA').textContent = label;
  const tname = (t) => (t.kind === 'plot' ? plotName(t.ref) : t.ref.name || (t.kind === 'seat' ? seatName(t.ref) : ''));
  const hint = S.fishing ? (S.fishing.bite ? '❗ 咬钩了，快收竿！' : '🎣 等鱼上钩…（走开就不钓了）') : !me.seat && S.target ? `${actionLabel(S.target)}：${tname(S.target)}` : '';
  if ($('prompt').textContent !== hint) { $('prompt').textContent = hint; $('prompt').classList.toggle('show', !!hint); }
  // 时钟
  const d = new Date(serverNow);
  const h = (d.getUTCHours() + 8) % 24;
  const shichen = ['子', '丑', '丑', '寅', '寅', '卯', '卯', '辰', '辰', '巳', '巳', '午', '午', '未', '未', '申', '申', '酉', '酉', '戌', '戌', '亥', '亥', '子'][h];
  const ct = `${shichen}时`;
  if ($('clock').textContent !== ct) $('clock').textContent = ct;
}
