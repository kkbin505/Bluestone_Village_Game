// 程序化像素素材：瓦片、物件、角色行走图。全部在启动时绘制到离屏 canvas。
import { TILE, W, H, GR, map, mulberry } from '/shared/map.js';

export const FW = 16, FH = 24; // 角色帧尺寸

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}
const painter = (g, ox = 0, oy = 0) => (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(ox + x, oy + y, w, h); };
function disc(g, cx, cy, r, col) {
  g.fillStyle = col;
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    g.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0');
}
const hash = (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0;

// ================= 地面瓦片 =================
function drawTile(g, kind, x, y, frame) {
  const ox = x * TILE, oy = y * TILE;
  const P = painter(g, ox, oy);
  const r = mulberry(hash(x, y) + kind * 7);
  const speck = (n, col) => { for (let i = 0; i < n; i++) P(Math.floor(r() * 16), Math.floor(r() * 16), 1, 1, col); };
  switch (kind) {
    case GR.GRASS:
      P(0, 0, 16, 16, '#6aa84f'); speck(10, '#5b9a43'); speck(6, '#7cba5c');
      if (r() < 0.5) { const bx = Math.floor(r() * 14), by = Math.floor(r() * 13); P(bx, by, 1, 2, '#4f8a3a'); P(bx + 1, by + 1, 1, 2, '#4f8a3a'); }
      break;
    case GR.PATH: {
      P(0, 0, 16, 16, '#8c8473');
      const cols = ['#b0a896', '#a7a08e', '#9f9784'];
      const v = hash(x, y) % 2;
      const slabs = v ? [[0, 0, 9, 7], [9, 0, 7, 7], [0, 7, 6, 9], [6, 7, 10, 9]] : [[0, 0, 6, 8], [6, 0, 10, 8], [0, 8, 10, 8], [10, 8, 6, 8]];
      for (const [sx, sy, sw, sh] of slabs) { const c = cols[Math.floor(r() * 3)]; P(sx + 1, sy + 1, sw - 1, sh - 1, c); P(sx + 1, sy + 1, sw - 1, 1, shade(c, 1.08)); }
      break;
    }
    case GR.PLAZA:
      P(0, 0, 16, 16, '#a89f8a');
      for (const [sx, sy] of [[0, 0], [8, 0], [0, 8], [8, 8]]) { const c = r() < 0.5 ? '#c2b9a5' : '#bab19c'; P(sx + 1, sy + 1, 7, 7, c); P(sx + 1, sy + 1, 7, 1, '#cec6b3'); }
      break;
    case GR.WATER:
      P(0, 0, 16, 16, '#3f86b8'); speck(8, '#367aa9');
      for (let i = 0; i < 2; i++) { const hx = (Math.floor(r() * 16) + frame * 3) % 14, hy = Math.floor(r() * 15); P(hx, hy, 3, 1, '#8cc3e6'); }
      break;
    case GR.BRIDGE:
      P(0, 0, 16, 16, '#6b4a2a');
      for (let i = 0; i < 16; i += 4) { P(i, 0, 3, 16, i % 8 ? '#a0703f' : '#946538'); P(i, 0, 3, 1, '#b88350'); }
      break;
    case GR.DIRT:
      P(0, 0, 16, 16, '#a98758'); speck(8, '#957347'); speck(5, '#bb9a6a');
      break;
    case GR.SEA:
      P(0, 0, 16, 16, '#2477ad'); speck(10, '#1f6a9c'); speck(4, '#3389bd');
      for (let i = 0; i < 2; i++) { const hx = (Math.floor(r() * 16) + frame * 4) % 14, hy = Math.floor(r() * 15); P(hx, hy, 3, 1, '#7fb6d8'); }
      if (r() < 0.35) P((Math.floor(r() * 14) + frame * 5) % 15, Math.floor(r() * 15), 2, 1, '#f3c46b'); // 夕阳碎金
      break;
    case GR.SAND:
      P(0, 0, 16, 16, '#e3cf9a'); speck(10, '#d4bd84'); speck(6, '#f0e0b0');
      break;
    case GR.CLIFF:
      P(0, 0, 16, 16, '#8a7560');
      P(0, 0, 16, 3, '#6aa84f'); P(0, 3, 16, 1, '#4f8a3a');
      for (let yy = 6; yy < 16; yy += 4) P(0, yy, 16, 1, '#6f5c49');
      speck(6, '#9c8770');
      P(0, 14, 16, 2, '#5e4c3c');
      break;
    case GR.WOOD:
      P(0, 0, 16, 16, '#7d5530');
      for (let i = 0; i < 16; i += 4) { P(0, i, 16, 3, (y + i / 4) % 2 ? '#b0804f' : '#a8784a'); }
      if (r() < 0.3) P(Math.floor(r() * 14), Math.floor(r() * 4) * 4 + 1, 1, 1, '#5a3a1e');
      break;
  }
}

function drawDecor(g, d) {
  const P = painter(g, d.tx * TILE, d.ty * TILE);
  const r = mulberry(hash(d.tx, d.ty) + 99);
  if (d.kind === 'flower') {
    const col = ['#e8554e', '#f2d14b', '#f4f1ea', '#a77be0'][d.c];
    for (let i = 0; i < 2; i++) {
      const x = 2 + Math.floor(r() * 11), y = 3 + Math.floor(r() * 10);
      P(x, y + 2, 1, 2, '#3f7a2e'); P(x - 1, y, 3, 1, col); P(x, y - 1, 1, 3, col); P(x, y, 1, 1, '#f7e27a');
    }
  } else if (d.kind === 'lotus') {
    disc(g, d.tx * TILE + 8, d.ty * TILE + 9, 4, '#3f8f4a');
    P(8, 9, 4, 1, '#2f6f38');
    if (r() < 0.6) { P(6, 5, 3, 3, '#f2a2bd'); P(7, 4, 1, 1, '#f7c6d6'); }
  } else if (d.kind === 'shell') {
    const x = 3 + Math.floor(r() * 9), y = 4 + Math.floor(r() * 8);
    P(x, y, 3, 2, '#f6e6e0'); P(x + 1, y - 1, 1, 1, '#f6e6e0'); P(x, y + 1, 3, 1, '#e3b9ac');
    if (r() < 0.5) { P(x + 6, y + 3, 2, 2, '#9fa3a8'); P(x + 6, y + 3, 1, 1, '#c2c6ca'); }
  } else if (d.kind === 'crop') {
    for (let x = 1; x < 16; x += 5) { P(x, 9, 3, 2, '#4e8f3a'); P(x + 1, 7, 1, 2, '#6cb04f'); }
  }
}

export function buildGround() {
  const frames = [0, 1].map((f) => {
    const [c, g] = mk(W * TILE, H * TILE);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawTile(g, map.ground[y][x], x, y, f);
    // 水岸（河/塘画沙边，海画浪花）
    const gAt = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? map.ground[y][x] : -1);
    const isW = (x, y) => [GR.WATER, GR.SEA, -1].includes(gAt(x, y));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (gAt(x, y) !== GR.SEA) continue;
      const ox = x * TILE, oy = y * TILE;
      const above = gAt(x, y - 1);
      if (above !== GR.SEA && above !== GR.WATER && above !== GR.BRIDGE) {
        g.fillStyle = '#e8f1f2';
        for (let i = 0; i < 16; i += 4) g.fillRect(ox + i, oy + ((i / 4 + x + f) % 2), 3, 2);
        g.fillStyle = 'rgba(232,241,242,0.5)';
        for (let i = 2; i < 16; i += 5) g.fillRect(ox + ((i + f * 2) % 16), oy + 4, 2, 1);
      }
      if (gAt(x - 1, y) === GR.BRIDGE || gAt(x + 1, y) === GR.BRIDGE) { g.fillStyle = 'rgba(232,241,242,0.6)'; g.fillRect(ox + (gAt(x - 1, y) === GR.BRIDGE ? 0 : 14), oy + 2 + f * 3, 2, 3); }
    }
    g.fillStyle = '#cdb88a';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (gAt(x, y) !== GR.WATER) continue;
      const ox = x * TILE, oy = y * TILE;
      if (y > 0 && !isW(x, y - 1) && map.ground[y - 1][x] !== GR.BRIDGE) g.fillRect(ox, oy, 16, 2);
      if (y < H - 1 && !isW(x, y + 1) && map.ground[y + 1][x] !== GR.BRIDGE) g.fillRect(ox, oy + 14, 16, 2);
      if (x > 0 && !isW(x - 1, y)) g.fillRect(ox, oy, 2, 16);
      if (x < W - 1 && !isW(x + 1, y)) g.fillRect(ox + 14, oy, 2, 16);
    }
    for (const d of map.decor) drawDecor(g, d);
    return c;
  });
  return frames;
}

// ================= 物件 =================
function treeSprite(v) {
  const [c, g] = mk(32, 44);
  const P = painter(g);
  const pal = v === 3 ? ['#c9708a', '#e59ab0', '#f6c6d4'] : v === 1 ? ['#2f6b3a', '#3f8448', '#5aa05a'] : ['#3e7a32', '#4f9140', '#6aad4f'];
  P(13, 30, 6, 13, '#6b4a2f'); P(17, 30, 2, 13, '#523621'); P(11, 41, 10, 3, '#5a3d25');
  disc(g, 16, 19, 12, pal[0]); disc(g, 9, 22, 7, pal[0]); disc(g, 23, 22, 7, pal[0]);
  disc(g, 16, 15, 10, pal[1]); disc(g, 10, 19, 6, pal[1]); disc(g, 22, 19, 6, pal[1]);
  disc(g, 13, 10, 4, pal[2]); disc(g, 20, 13, 3, pal[2]);
  const r = mulberry(v * 31 + 5);
  const img = g.getImageData(0, 0, 32, 32);
  for (let i = 0; i < 50; i++) {
    const x = Math.floor(r() * 32), y = Math.floor(r() * 32);
    if (img.data[(y * 32 + x) * 4 + 3]) P(x, y, 1, 1, r() < 0.5 ? pal[0] : pal[2]);
  }
  return c;
}

function bigTreeSprite() {
  const [c, g] = mk(84, 92);
  const P = painter(g);
  P(34, 52, 16, 38, '#6b4a2f'); P(44, 52, 6, 38, '#523621'); P(28, 86, 28, 6, '#5a3d25'); P(38, 60, 2, 20, '#4d331f');
  disc(g, 42, 34, 30, '#3a7230'); disc(g, 20, 42, 16, '#3a7230'); disc(g, 64, 42, 16, '#3a7230');
  disc(g, 42, 28, 25, '#4a8a3d'); disc(g, 22, 36, 12, '#4a8a3d'); disc(g, 62, 36, 12, '#4a8a3d');
  disc(g, 34, 18, 10, '#66a752'); disc(g, 54, 24, 8, '#66a752'); disc(g, 22, 32, 5, '#66a752');
  const r = mulberry(777);
  const img = g.getImageData(0, 0, 84, 70);
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(r() * 84), y = Math.floor(r() * 70);
    if (img.data[(y * 84 + x) * 4 + 3]) P(x, y, 2, 1, r() < 0.5 ? '#3a7230' : '#78b862');
  }
  // 红绸带
  P(30, 58, 24, 2, '#c8362f'); P(52, 60, 2, 8, '#c8362f'); P(49, 60, 2, 6, '#a82a25');
  return c;
}

function pineSprite() {
  const [c, g] = mk(26, 50);
  const P = painter(g);
  P(11, 40, 4, 10, '#5a3d25'); P(13, 40, 2, 10, '#47301d');
  const layers = [[3, 40, 20], [5, 32, 16], [7, 24, 12], [9, 16, 8], [11, 8, 4]];
  for (const [x0, y0, w] of layers) {
    for (let i = 0; i < 9; i++) {
      const inset = Math.round(i * (w / 2) / 9);
      P(x0 + inset, y0 - i, w - inset * 2, 1, i < 3 ? '#2b5236' : '#356542');
    }
    P(x0 + 2, y0 - 2, 3, 1, '#4f8350'); P(x0 + w - 6, y0 - 4, 2, 1, '#4f8350');
  }
  P(12, 1, 2, 7, '#2b5236');
  return c;
}

function boatSprite() {
  const [c, g] = mk(34, 26);
  const P = painter(g);
  P(15, 2, 2, 17, '#5a3d25');                                   // 桅杆
  P(17, 4, 9, 11, '#e8dcc0'); P(17, 4, 9, 1, '#cdbf9f'); P(25, 4, 1, 11, '#cdbf9f'); // 帆
  P(2, 19, 30, 3, '#7a5535'); P(4, 22, 26, 2, '#5e4028'); P(0, 17, 4, 3, '#7a5535'); P(30, 17, 4, 3, '#7a5535');
  P(2, 19, 30, 1, '#9b6b3d');
  P(4, 24, 26, 2, 'rgba(232,241,242,0.6)');                     // 船下水纹
  return c;
}

function bambooSprite(seed) {
  const [c, g] = mk(16, 44);
  const P = painter(g);
  const r = mulberry(seed);
  for (const x of [2, 7, 12]) {
    const top = 2 + Math.floor(r() * 12);
    P(x, top, 2, 44 - top, '#6fa84a'); P(x + 1, top, 1, 44 - top, '#5a9038');
    for (let y = top + 5; y < 44; y += 7) P(x, y, 2, 1, '#3f6f2a');
    for (let y = top + 2; y < 34; y += 6) { const s = (y / 6) % 2 ? 1 : -1; P(s > 0 ? x + 2 : x - 3, y, 3, 1, '#4f8f34'); P(s > 0 ? x + 4 : x - 4, y + 1, 2, 1, '#4f8f34'); }
  }
  return c;
}

function wellSprite() {
  const [c, g] = mk(32, 38);
  const P = painter(g);
  P(5, 4, 2, 18, '#6b4a2f'); P(25, 4, 2, 18, '#6b4a2f');
  P(2, 1, 28, 4, '#4a4f5c'); P(4, 0, 24, 1, '#5c6270'); P(0, 3, 3, 2, '#4a4f5c'); P(29, 3, 3, 2, '#4a4f5c');
  P(7, 9, 18, 2, '#7a5535'); P(15, 11, 1, 6, '#d8c9a0'); P(13, 16, 5, 4, '#7a5535'); P(13, 16, 5, 1, '#9b6b3d');
  P(3, 21, 26, 15, '#8d8d8d'); P(2, 20, 28, 4, '#a9a9a9'); P(6, 21, 20, 2, '#1d3346');
  for (let y = 26; y < 36; y += 4) for (let x = 3 + (y % 8 ? 0 : 3); x < 29; x += 6) P(x, y, 1, 3, '#767676');
  P(3, 35, 26, 1, '#6a6a6a');
  return c;
}

// 草药：12×12，长在草地上
const herbCache = {};
export function herbSprite(kind) {
  if (herbCache[kind]) return herbCache[kind];
  const [c, g] = mk(12, 12);
  const P = painter(g);
  if (kind === 'lingzhi') {
    P(5, 7, 2, 5, '#e8d9b8');
    P(2, 4, 8, 3, '#8a3a1e'); P(1, 5, 10, 2, '#a8482a'); P(3, 3, 6, 1, '#c46a3e'); P(3, 5, 2, 1, '#e08a5a');
  } else {
    const leaf = { mint: '#4fb84f', moxa: '#8aa87a', honeysuckle: '#3f8f3f' }[kind] || '#4fb84f';
    const dark = shade(leaf, 0.7);
    P(5, 4, 1, 8, dark);
    P(2, 6, 3, 2, leaf); P(7, 5, 3, 2, leaf); P(3, 9, 2, 2, leaf); P(7, 8, 3, 2, leaf); P(4, 2, 3, 3, leaf);
    P(2, 7, 2, 1, dark); P(8, 6, 2, 1, dark);
    if (kind === 'honeysuckle') { P(3, 1, 2, 2, '#fff6c8'); P(7, 3, 2, 2, '#f5c84a'); P(1, 5, 1, 1, '#fff6c8'); }
    if (kind === 'moxa') { P(4, 1, 1, 1, '#c8d8c0'); P(8, 4, 1, 1, '#c8d8c0'); }
  }
  return (herbCache[kind] = c);
}

function simpleSprites() {
  const s = {};
  {
    // 木牌
    const [c2, g2] = mk(16, 20); const P2 = painter(g2);
    P2(7, 8, 2, 12, '#5a3a1e'); P2(1, 1, 14, 9, '#5a3a1e'); P2(2, 2, 12, 7, '#b9844f'); P2(3, 4, 6, 1, '#5a3a1e'); P2(3, 6, 9, 1, '#5a3a1e');
    s.signboard = c2;
  }
  let [c, g] = mk(32, 14); let P = painter(g);
  P(3, 9, 2, 5, '#5a3a1e'); P(27, 9, 2, 5, '#5a3a1e'); P(1, 6, 30, 3, '#9b6b3d'); P(1, 6, 30, 1, '#b9844f'); P(1, 9, 30, 1, '#6b4a2a');
  s.bench = c;
  [c, g] = mk(16, 16); P = painter(g);
  P(3, 10, 2, 6, '#5a3a1e'); P(11, 10, 2, 6, '#5a3a1e'); P(1, 5, 14, 5, '#8a5a32'); P(1, 5, 14, 1, '#a8703f'); P(1, 10, 14, 1, '#5a3a1e');
  P(5, 2, 5, 4, '#e8e2d0'); P(10, 3, 2, 1, '#e8e2d0'); P(6, 1, 3, 1, '#d0c8b2'); P(2, 4, 2, 2, '#e8e2d0'); P(12, 6, 2, 2, '#e8e2d0');
  s.table = c;
  [c, g] = mk(12, 9); P = painter(g);
  P(2, 3, 2, 6, '#5a3a1e'); P(8, 3, 2, 6, '#5a3a1e'); P(1, 1, 10, 3, '#8a5a32'); P(1, 1, 10, 1, '#a8703f');
  s.stool = c;
  [c, g] = mk(12, 32); P = painter(g);
  P(1, 4, 2, 28, '#4a3a2a'); P(1, 4, 9, 2, '#4a3a2a'); P(0, 30, 4, 2, '#3a2c1f');
  P(6, 6, 1, 2, '#2a2a2a'); P(4, 8, 6, 9, '#c8362f'); P(4, 8, 6, 1, '#2a2a2a'); P(4, 16, 6, 1, '#2a2a2a'); P(5, 10, 3, 5, '#f06a4f'); P(6, 17, 2, 2, '#e8c050');
  s.lantern = c;
  [c, g] = mk(16, 12); P = painter(g);
  P(2, 4, 12, 8, '#8b8f94'); P(4, 2, 8, 3, '#9fa3a8'); P(4, 2, 5, 1, '#b5b9be'); P(10, 6, 4, 6, '#74787d'); P(2, 11, 12, 1, '#5f6368');
  s.rock = c;
  [c, g] = mk(16, 26); P = painter(g);
  P(3, 4, 10, 18, '#8f949a'); P(4, 3, 8, 1, '#8f949a'); P(3, 4, 10, 1, '#a6abb0'); P(1, 21, 14, 5, '#6f7378');
  for (let y = 7; y < 19; y += 4) P(7, y, 2, 2, '#4a4e53');
  s.stele = c;
  [c, g] = mk(32, 22); P = painter(g);
  P(1, 2, 2, 20, '#6b4a2f'); P(29, 2, 2, 20, '#6b4a2f'); P(0, 2, 32, 2, '#7a5535'); P(0, 11, 32, 2, '#7a5535');
  for (let x = 4; x < 29; x += 5) { P(x, 4, 3, 5, x % 2 ? '#6d8f3c' : '#8a7a3a'); P(x + 1, 13, 3, 5, x % 2 ? '#a06a3a' : '#5f8a4a'); }
  s.rack = c;
  return s;
}

function railSprite(tw) {
  const [c, g] = mk(tw * TILE, 10);
  const P = painter(g);
  P(0, 2, tw * TILE, 2, '#8b3a2c'); P(0, 2, tw * TILE, 1, '#a84a38');
  for (let x = 0; x < tw * TILE; x += 8) P(x, 2, 2, 8, '#7a3024');
  return c;
}

function gateSprite() {
  const [c, g] = mk(96, 70);
  const P = painter(g);
  P(4, 22, 8, 44, '#a83a2c'); P(84, 22, 8, 44, '#a83a2c'); P(10, 22, 2, 44, '#8b2e23'); P(90, 22, 2, 44, '#8b2e23');
  P(2, 62, 12, 8, '#8f949a'); P(82, 62, 12, 8, '#8f949a');
  P(0, 32, 96, 5, '#8b2e23'); P(0, 32, 96, 1, '#a84a38');
  P(4, 19, 88, 4, '#8b2e23');
  P(30, 21, 36, 13, '#2c2a3a'); P(31, 22, 34, 11, '#3a3850'); P(30, 21, 36, 1, '#d9b44a'); P(30, 33, 36, 1, '#d9b44a');
  g.fillStyle = '#e6c35c'; g.font = 'bold 9px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('青石村', 48, 28);
  P(0, 9, 96, 9, '#3d4452'); for (let x = 2; x < 96; x += 4) P(x, 10, 1, 8, '#30363f');
  P(0, 17, 96, 2, '#2a2f38'); P(6, 5, 84, 4, '#2f3542'); P(0, 6, 5, 4, '#4b5363'); P(91, 6, 5, 4, '#4b5363'); P(2, 3, 4, 3, '#2f3542'); P(90, 3, 4, 3, '#2f3542');
  return c;
}

const HOUSE_STYLE = {
  tea: { wall: '#d9cbb0', roof: '#4b5563', ridge: '#353c48', wood: '#6b3f26' },
  med: { wall: '#d6cdb8', roof: '#3f5d4a', ridge: '#2c4434', wood: '#5a3a24' },
  school: { wall: '#e3dccb', roof: '#3d4a66', ridge: '#2b3550', wood: '#5f3a26' },
  home: { wall: '#cdbb9a', roof: '#5a5049', ridge: '#433b35', wood: '#6b4a2f' },
  home2: { wall: '#c9b597', roof: '#6b4a3a', ridge: '#4f3529', wood: '#5e3f28' },
  arcade: { wall: '#dcc6a0', roof: '#7a2f2f', ridge: '#5a2020', wood: '#4a2a1a' },
  burger: { wall: '#ecd9ae', roof: '#b8502e', ridge: '#7c2e1a', wood: '#5a3420' },
};

function arcadeSprite() {
  const [c, g] = mk(16, 30);
  const P = painter(g);
  P(1, 0, 14, 5, '#3a1f16'); P(2, 1, 12, 3, '#e8b84a'); P(3, 2, 10, 1, '#fff0b0');   // 灯箱招牌
  P(1, 5, 14, 23, '#7a2f2f'); P(1, 5, 1, 23, '#9b4038'); P(14, 5, 1, 23, '#5a2020');   // 木机身
  P(3, 7, 10, 8, '#1a1a24'); P(4, 8, 8, 6, '#2b4a7a');                                 // 屏幕
  P(5, 9, 2, 2, '#f2d14b'); P(8, 11, 3, 1, '#8fd16a'); P(4, 12, 8, 1, '#5a8a3a');
  P(2, 16, 12, 4, '#b8863a'); P(2, 16, 12, 1, '#d9a85a');                              // 操作台
  P(4, 15, 1, 2, '#2a2a2a'); P(3, 14, 3, 1, '#c8362f');                                // 摇杆
  P(9, 17, 2, 1, '#c8362f'); P(12, 17, 1, 1, '#2a6ac8');                               // 按键
  P(4, 22, 8, 4, '#5a2020'); P(7, 23, 2, 1, '#d9b44a');                                // 投币口
  P(1, 28, 14, 2, '#3a1f16');
  return c;
}

function houseSprite(tw, th, style, sign) {
  const st = HOUSE_STYLE[style];
  const Wd = tw * TILE + 8, Hh = Math.round((th + 2.5) * TILE);
  const [c, g] = mk(Wd, Hh);
  const P = painter(g);
  const wallTop = Hh - th * TILE + 4, rb = wallTop + 8, cx = Math.floor(Wd / 2);
  // 墙
  P(4, wallTop, tw * TILE, Hh - wallTop, st.wall);
  P(4, Hh - 5, tw * TILE, 5, '#7d7a72'); P(4, Hh - 5, tw * TILE, 1, '#8f8c83');
  for (let x = 4; x <= Wd - 7; x += 3 * TILE) P(x, wallTop, 3, Hh - wallTop - 5, st.wood);
  P(Wd - 7, wallTop, 3, Hh - wallTop - 5, st.wood);
  P(4, rb + 1, tw * TILE, 2, st.wood);
  // 门
  P(cx - 8, Hh - 28, 16, 23, st.wood); P(cx - 7, Hh - 27, 14, 22, '#5a3520'); P(cx, Hh - 27, 1, 22, '#3e2414');
  P(cx - 3, Hh - 17, 1, 2, '#d9b44a'); P(cx + 2, Hh - 17, 1, 2, '#d9b44a');
  // 窗
  for (const wx of [cx - 8 - 22, cx + 8 + 8]) {
    if (wx < 8 || wx + 14 > Wd - 8) continue;
    P(wx, Hh - 26, 14, 12, st.wood); P(wx + 1, Hh - 25, 12, 10, '#ece0c2');
    for (let i = 3; i < 12; i += 3) P(wx + 1 + i, Hh - 25, 1, 10, st.wood);
    P(wx + 1, Hh - 20, 12, 1, st.wood);
  }
  // 屋顶
  for (let y = 6; y < rb; y++) {
    const inset = Math.round(9 * (1 - (y - 6) / (rb - 6)));
    P(inset, y, Wd - 2 * inset, 1, st.roof);
  }
  for (let x = 2; x < Wd - 2; x += 4) P(x, 8, 1, rb - 10, shade(st.roof, 0.82));
  P(0, rb - 3, Wd, 3, shade(st.roof, 0.7)); P(0, rb - 6, 3, 3, shade(st.roof, 1.2)); P(Wd - 3, rb - 6, 3, 3, shade(st.roof, 1.2));
  P(6, 3, Wd - 12, 4, st.ridge); P(2, 1, 6, 3, st.ridge); P(Wd - 8, 1, 6, 3, st.ridge);
  // 匾额
  if (sign) {
    P(cx - 10, rb + 3, 20, 13, '#2c2a3a'); P(cx - 10, rb + 3, 20, 1, '#d9b44a'); P(cx - 10, rb + 15, 20, 1, '#d9b44a');
    g.fillStyle = '#e6c35c'; g.font = 'bold 10px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(sign, cx, rb + 10);
  }
  if (style === 'burger') { // 门边挂一块小汉堡招牌
    for (const lx of [10, Wd - 18]) {
      P(lx + 3, rb, 1, 3, '#2a2a2a');
      P(lx, rb + 3, 8, 3, '#d9963a'); P(lx + 1, rb + 3, 6, 1, '#f0c070');
      P(lx, rb + 6, 8, 1, '#5aa83a'); P(lx, rb + 7, 8, 2, '#7a3a1e'); P(lx, rb + 9, 8, 2, '#d9963a');
    }
  }
  if (style === 'tea' || style === 'arcade') for (const lx of [10, Wd - 16]) { P(lx + 2, rb, 1, 3, '#2a2a2a'); P(lx, rb + 3, 6, 8, '#c8362f'); P(lx + 1, rb + 5, 3, 4, '#f06a4f'); }
  return c;
}

// ================= 菜园 =================
// 自动浇水的大木桶（架在高处，竹管从桶底接出）
function tankSprite() {
  const [c, g] = mk(16, 32);
  const P = painter(g);
  P(2, 18, 2, 14, '#6b4a2a'); P(12, 18, 2, 14, '#6b4a2a');          // 腿
  P(3, 24, 10, 1, '#5a3d22'); P(4, 21, 1, 1, '#5a3d22'); P(11, 21, 1, 1, '#5a3d22');
  P(1, 5, 14, 14, '#9a6a3a');                                         // 桶身
  for (let x = 3; x < 15; x += 3) P(x, 5, 1, 14, '#875a30');
  P(1, 5, 1, 14, '#b8834c');
  P(1, 7, 14, 1, '#4a3a2a'); P(1, 16, 14, 1, '#4a3a2a');               // 铁箍
  P(1, 4, 14, 2, '#6b4a2a'); P(2, 4, 12, 1, '#4d8fc0'); P(4, 4, 3, 1, '#8cc4e8'); // 水面
  P(0, 18, 3, 2, '#9fbf5a'); P(0, 18, 3, 1, '#c3dc7a');                 // 出水竹管
  P(5, 10, 6, 3, '#c9a25a'); P(6, 11, 4, 1, '#7a4a22');                 // 木牌
  return c;
}
function scarecrowSprite() {
  const [c, g] = mk(16, 28);
  const P = painter(g);
  P(7, 8, 2, 20, '#7a5a32');
  P(0, 12, 16, 2, '#7a5a32');
  P(0, 12, 2, 3, '#e6c35a'); P(14, 12, 2, 3, '#e6c35a');               // 稻草手
  P(3, 11, 10, 8, '#b8483a'); P(3, 11, 10, 1, '#d0604c');               // 衣服
  P(4, 14, 3, 3, '#e0b04a'); P(10, 16, 2, 2, '#5a7ab0');                // 补丁
  P(5, 19, 6, 2, '#e6c35a'); P(6, 21, 1, 1, '#e6c35a'); P(9, 21, 1, 1, '#e6c35a');
  P(5, 5, 6, 6, '#ecd9a4');                                             // 头
  P(6, 7, 1, 1, '#3a2a1a'); P(9, 7, 1, 1, '#3a2a1a'); P(7, 9, 2, 1, '#c0503c');
  P(2, 4, 12, 2, '#c9a25a'); P(4, 1, 8, 3, '#c9a25a'); P(4, 3, 8, 1, '#a8823e'); // 斗笠
  return c;
}

// 菜畦（干 / 湿）。16×16，画在地面层
const bedCache = {};
export function bedSprite(wet) {
  if (bedCache[wet]) return bedCache[wet];
  const [c, g] = mk(16, 16);
  const P = painter(g);
  const base = wet ? '#5e3b23' : '#8e6239';
  P(1, 2, 14, 13, base);
  P(1, 2, 14, 1, wet ? '#7a4f30' : '#a8774a');
  P(1, 13, 14, 2, wet ? '#432916' : '#6e4a2a');
  for (const y of [5, 8, 11]) P(2, y, 12, 1, wet ? '#4c2f1b' : '#7a532f');
  if (wet) { P(4, 6, 1, 1, '#8aa8c0'); P(11, 9, 1, 1, '#8aa8c0'); P(7, 12, 1, 1, '#8aa8c0'); }
  return (bedCache[wet] = c);
}

// 作物：16×20，底边对齐菜畦底边。stage 0 种子 / 1 发芽 / 2 长叶 / 3 成熟
const cropCache = {};
export function cropSprite(crop, st) {
  const key = crop + st;
  if (cropCache[key]) return cropCache[key];
  const [c, g] = mk(16, 20);
  const P = painter(g);
  const leaf = '#5e9e3c', leaf2 = '#7dc25a', dark = '#3f7a2e';
  if (st === 0) {
    P(5, 13, 6, 2, '#6e4a2c'); P(6, 12, 4, 1, '#7d5634');
    P(7, 11, 1, 1, leaf2); P(9, 12, 1, 1, leaf2);
  } else if (st === 1) {
    P(5, 14, 6, 1, '#6e4a2c');
    P(7, 10, 1, 4, leaf); P(5, 9, 2, 2, leaf2); P(8, 8, 2, 2, leaf2); P(4, 9, 1, 1, leaf);
  } else if (crop === 'cabbage') {
    if (st === 2) { P(4, 10, 8, 5, leaf); P(5, 9, 6, 1, leaf); P(6, 10, 4, 3, '#a9d98a'); P(3, 12, 1, 2, dark); P(12, 12, 1, 2, dark); }
    else {
      P(2, 9, 12, 7, leaf); P(1, 11, 14, 4, leaf); P(1, 14, 14, 1, dark);
      P(4, 6, 8, 8, '#cfe8a8'); P(5, 5, 6, 1, '#cfe8a8'); P(4, 11, 8, 2, '#a9d07e');
      P(7, 6, 1, 7, '#e6f4cc'); P(5, 8, 1, 1, '#a9d07e'); P(10, 8, 1, 1, '#a9d07e');
    }
  } else if (crop === 'carrot') {
    const tops = st === 2 ? [[5, 7], [7, 5], [9, 6], [11, 8]] : [[3, 5], [5, 3], [7, 2], [9, 3], [11, 4], [12, 6]];
    for (const [x, y] of tops) { P(x, y, 1, 14 - y, leaf); P(x - 1, y, 1, 1, leaf2); P(x + 1, y + 2, 1, 1, leaf2); P(x - 1, y + 4, 1, 1, leaf2); }
    if (st === 3) { P(5, 12, 6, 3, '#e8742a'); P(6, 15, 4, 1, '#c85d1d'); P(6, 12, 1, 2, '#f39a55'); }
  } else if (crop === 'tomato') {
    P(11, st === 2 ? 4 : 1, 1, 14, '#8a6a3c');                         // 竹竿
    P(5, 5, 5, 3, leaf); P(4, 9, 6, 3, leaf); P(7, 12, 5, 2, leaf); P(6, 3, 3, 2, leaf2); P(9, 7, 2, 2, leaf2);
    P(7, 5, 1, 9, dark);
    if (st === 2) { P(9, 9, 2, 2, '#9ccf5a'); P(4, 12, 2, 2, '#9ccf5a'); }
    else for (const [x, y] of [[3, 6], [9, 9], [4, 12], [10, 3]]) { P(x, y, 3, 3, '#e2382f'); P(x, y + 2, 3, 1, '#b82a24'); P(x, y, 1, 1, '#f5867a'); P(x + 1, y - 1, 1, 1, dark); }
  } else if (crop === 'pumpkin') {
    P(2, 10, 5, 4, leaf); P(10, 9, 5, 4, leaf); P(3, 10, 2, 1, leaf2); P(11, 9, 2, 1, leaf2);
    P(6, 13, 5, 1, dark); P(5, 12, 1, 1, dark);
    if (st === 2) { P(7, 9, 2, 2, '#f2c94c'); P(8, 10, 1, 1, '#e08a2a'); }
    else {
      P(3, 9, 10, 6, '#e8862a'); P(4, 8, 8, 1, '#e8862a'); P(4, 15, 8, 1, '#c86a1c');
      P(6, 9, 1, 6, '#c86a1c'); P(9, 9, 1, 6, '#c86a1c'); P(4, 10, 1, 2, '#f5a855');
      P(7, 6, 2, 3, '#5a7a2e'); P(12, 8, 3, 3, leaf);
    }
  }
  return (cropCache[key] = c);
}

const spriteCache = new Map();
let simple;
export function objectSprite(o) {
  simple ||= simpleSprites();
  const key = o.kind === 'house' ? `house:${o.tw}:${o.th}:${o.style}:${o.sign}` : o.kind === 'tree' ? `tree:${o.v}` : o.kind === 'bamboo' ? `bamboo:${(o.tx * 3 + o.ty) % 6}` : o.kind === 'rail' ? `rail:${o.tw}` : o.kind;
  if (!spriteCache.has(key)) {
    let s;
    switch (o.kind) {
      case 'house': s = houseSprite(o.tw, o.th, o.style, o.sign); break;
      case 'tree': s = treeSprite(o.v); break;
      case 'bigtree': s = bigTreeSprite(); break;
      case 'bamboo': s = bambooSprite((o.tx * 3 + o.ty) % 6 + 1); break;
      case 'well': s = wellSprite(); break;
      case 'pine': s = pineSprite(); break;
      case 'boat': s = boatSprite(); break;
      case 'arcade': s = arcadeSprite(); break;
      case 'tank': s = tankSprite(); break;
      case 'scarecrow': s = scarecrowSprite(); break;
      case 'gate': s = gateSprite(); break;
      case 'rail': s = railSprite(o.tw); break;
      default: s = simple[o.kind];
    }
    spriteCache.set(key, s);
  }
  return spriteCache.get(key);
}

// ================= 角色 =================
// dir: 0 下, 1 左, 2 右, 3 上；frame: 0 站, 1 迈一只脚, 2 两脚交错（身体最高）, 3 迈另一只脚
// 脚落地的两帧整个上身下沉 1 像素，走起来才有一颠一颠的重心起伏
function drawChar(g, ox, oy, L, dir, f, sit) {
  const P = painter(g, ox, oy);
  const dark = shade(L.robe, 0.78), hairD = shade(L.hair, 0.8);
  const step = !sit && (f === 1 || f === 3);
  const sy = sit ? 3 : step ? 1 : 0;
  const side = dir === 1;

  // 背后的长发/马尾（正面视角时在身体后面）
  if (dir === 0 && L.style === 'long') { P(3, 5 + sy, 10, 10, L.hair); }

  // 腿
  if (!sit) {
    if (!side) {
      // 正面/背面：抬起的那只脚缩到袍子下面，只露出一点鞋
      const leg = (x, shoeX, up) => {
        if (up) { P(x, 20, 2, 2, '#1e1a17'); return; }
        P(x, 19, 2, 3, '#2b2b33'); P(shoeX, 22, 3, 2, '#1e1a17');
      };
      leg(5, 4, f === 1); leg(9, 9, f === 3);
    } else {
      // 侧面：远侧的腿画暗一点，两条腿一前一后交替，中间一帧并拢
      const near = (lx) => { P(lx, 19, 2, 3, '#2b2b33'); P(lx - 1, 22, 3, 2, '#1e1a17'); };
      const far = (lx) => { P(lx, 19, 2, 3, '#1c1c23'); P(lx - 1, 22, 3, 2, '#120f0d'); };
      if (f === 1) { far(10); near(4); }
      else if (f === 3) { near(10); far(4); }
      else if (f === 2) { P(8, 19, 2, 2, '#1c1c23'); P(8, 21, 3, 1, '#120f0d'); near(7); }
      else near(7);
    }
  } else {
    if (!side) P(4, 20, 8, 2, dark); else P(2, 20, 8, 2, dark);
  }

  // 身体（袍）
  if (!side) {
    P(4, 10 + sy, 8, 10 - sy, L.robe); P(3, 16 + sy, 10, 4 - sy, L.robe);
    P(11, 10 + sy, 1, 10 - sy, dark); P(3, 19, 10, 1, dark);
    if (dir === 0) { P(7, 10 + sy, 2, 4, L.robe2); P(6, 10 + sy, 1, 2, L.robe2); P(9, 10 + sy, 1, 2, L.robe2); }
    P(4, 14 + sy, 8, 1, L.belt);
    const la = f === 1 ? 1 : f === 3 ? -1 : 0, ra = -la;   // 手臂和腿反着摆
    P(2, 11 + sy + la, 2, 6, dark); P(12, 11 + sy + ra, 2, 6, dark);
    if (dir === 0) { P(2, 17 + sy + la, 2, 1, L.skin); P(12, 17 + sy + ra, 2, 1, L.skin); }
  } else {
    P(5, 10 + sy, 6, 10 - sy, L.robe); P(4, 16 + sy, 8, 4 - sy, L.robe); P(4, 19, 8, 1, dark);
    P(5, 10 + sy, 2, 3, L.robe2);
    P(5, 14 + sy, 6, 1, L.belt);
    const sw = f === 1 ? 2 : f === 3 ? -2 : 0;
    P(7 + sw, 11 + sy, 2, 6, dark); P(7 + sw, 17 + sy, 2, 1, L.skin);
  }

  // 头
  const hy = sy;
  if (dir === 0) {
    P(4, 4 + hy, 8, 6, L.skin);
    P(4, 2 + hy, 8, 2, L.hair); P(3, 3 + hy, 10, 2, L.hair); P(3, 4 + hy, 1, 4, L.hair); P(12, 4 + hy, 1, 4, L.hair);
    P(5, 5 + hy, 2, 1, L.hair); P(9, 5 + hy, 2, 1, L.hair);
    P(6, 6 + hy, 1, 2, '#222'); P(9, 6 + hy, 1, 2, '#222');
    P(5, 8 + hy, 1, 1, '#eaa0a0'); P(10, 8 + hy, 1, 1, '#eaa0a0');
    if (L.style === 'long') { P(3, 4 + hy, 1, 9, L.hair); P(12, 4 + hy, 1, 9, L.hair); }
  } else if (dir === 3) {
    P(3, 2 + hy, 10, 8, L.hair); P(4, 2 + hy, 8, 1, hairD);
    P(5, 9 + hy, 6, 1, L.skin);
    if (L.style === 'long') P(4, 9 + hy, 8, 7, L.hair);
    if (L.style === 'ponytail') P(7, 8 + hy, 2, 7, L.hair);
  } else {
    P(4, 2 + hy, 8, 8, L.hair); P(4, 4 + hy, 5, 6, L.skin); P(3, 5 + hy, 1, 3, L.skin);
    P(4, 4 + hy, 5, 1, L.hair); P(9, 3 + hy, 3, 6, L.hair);
    P(5, 6 + hy, 1, 2, '#222'); P(5, 8 + hy, 1, 1, '#eaa0a0');
    if (L.style === 'long') P(9, 4 + hy, 3, 10, L.hair);
    if (L.style === 'ponytail') { P(11, 4 + hy, 2, 2, L.hair); P(12, 6 + hy, 2, 7, L.hair); }
  }
  // 发型/帽子
  const topX = side ? 7 : 6;
  switch (L.style) {
    case 'bun': P(topX, 0 + hy, 4, 2, L.hair); P(topX + 1, 0 + hy, 2, 1, hairD); if (dir !== 3) P(topX + 4, 1 + hy, 2, 1, '#d4af37'); break;
    case 'ponytail': P(topX, 1 + hy, 4, 1, L.hair); P(topX + 1, 1 + hy, 2, 1, '#c8362f'); break;
    case 'cap': P(4, 0 + hy, 8, 3, '#2f3542'); P(3, 2 + hy, 10, 1, '#2f3542'); if (dir === 3) { P(4, 3 + hy, 1, 6, '#2f3542'); P(11, 3 + hy, 1, 6, '#2f3542'); } break;
    case 'hat': P(5, 0 + hy, 6, 2, '#3b3b3b'); P(4, 1 + hy, 8, 2, '#3b3b3b'); P(7, 0 + hy, 2, 1, '#d4af37'); break;
    case 'twin': P(2, 1 + hy, 3, 3, L.hair); P(11, 1 + hy, 3, 3, L.hair); P(3, 1 + hy, 1, 1, '#c8362f'); P(12, 1 + hy, 1, 1, '#c8362f'); break;
    case 'long': if (dir !== 3) P(topX + 3, 2 + hy, 2, 1, '#d4af37'); break;
  }
  if (L.acc === 'pin' && dir !== 3) P(side ? 10 : 11, 2 + hy, 3, 1, '#e8e2d0');
  // 配饰
  if (L.acc === 'sword') {
    if (dir === 0) { P(12, 6 + hy, 1, 5, '#6b4a2a'); P(11, 9 + hy, 3, 1, '#d4af37'); }
    else if (dir === 3) { for (let i = 0; i < 9; i++) P(4 + i, 18 + hy - i, 1, 2, '#4a3220'); P(12, 8 + hy, 2, 1, '#d4af37'); }
    else { P(11, 8 + hy, 1, 9, '#4a3220'); P(10, 9 + hy, 3, 1, '#d4af37'); }
  } else if (L.acc === 'fan' && dir === 0) { P(12, 15 + hy, 3, 3, '#f0e6c8'); P(12, 17 + hy, 3, 1, '#a08a60'); }
  else if (L.acc === 'gourd' && dir !== 3) { P(side ? 9 : 3, 14 + hy, 2, 2, '#d9a441'); P(side ? 9 : 3, 16 + hy, 3, 3, '#c79a3c'); }
}

// 4 行行走（下/左/右/上 × 4 帧）+ 第 5 行坐姿（4 方向）
const sheetCache = new Map();
export function charSheet(look) {
  const key = JSON.stringify(look);
  if (sheetCache.has(key)) return sheetCache.get(key);
  const [c, g] = mk(FW * 4, FH * 5);
  const [tmp, tg] = mk(FW, FH);
  for (let d = 0; d < 4; d++) {
    for (let f = 0; f < 5; f++) {
      const sit = f === 4;
      const row = sit ? 4 : d, col = sit ? d : f;
      if (d === 2) {
        tg.clearRect(0, 0, FW, FH);
        drawChar(tg, 0, 0, look, 1, sit ? 0 : f, sit);
        g.save(); g.translate(col * FW + FW, row * FH); g.scale(-1, 1); g.drawImage(tmp, 0, 0); g.restore();
      } else drawChar(g, col * FW, row * FH, look, d, sit ? 0 : f, sit);
    }
  }
  sheetCache.set(key, c);
  return c;
}

// 柯基「黄豆」：侧面朝左，22×16。frame 0 站 / 1、2 跑 / 3 坐。没有尾巴，圆屁股。
export const DOG_W = 22, DOG_H = 16;
export function dogSprite(frame) {
  const [c, g] = mk(DOG_W, DOG_H);
  const P = painter(g);
  const tan = '#d9893a', dark = '#b86e28', white = '#f6efe4', ink = '#2a1a12';
  const sit = frame === 3;
  const by = sit ? 1 : 0; // 坐下时身体后半段压低
  // 腿（先画，身体盖在上面）
  const legs = frame === 1 ? [[3, 0], [7, 0], [13, 0], [17, 0]]      // 前腿前伸、后腿后蹬
    : frame === 2 ? [[5, 0], [6, 0], [14, 0], [15, 0]]                 // 收腿
      : [[5, 0], [7, 0], [14, 0], [16, 0]];
  if (!sit) for (const [lx] of legs) { P(lx, 12, 2, 2, tan); P(lx, 14, 2, 1, white); }
  else { P(5, 12, 2, 2, tan); P(5, 14, 2, 1, white); P(7, 12, 2, 2, tan); P(7, 14, 2, 1, white); P(13, 13, 6, 2, tan); P(12, 14, 3, 1, white); }
  // 身体
  P(5, 6, 13, 6 + (sit ? 1 : 0), tan);
  P(5, 6, 13, 1, dark);
  P(6, 10 + by, 10, 2, white);           // 白肚皮
  // 圆屁股（没有尾巴），带一撮白毛
  P(17, 7 + by, 2, 4, tan); P(18, 8 + by, 1, 2, white); P(17, 6 + by, 1, 1, dark);
  if (sit) P(13, 12, 6, 1, tan);
  // 胸口白毛
  P(3, 7, 4, 5, white);
  // 头
  P(1, 2, 7, 6, tan);
  P(0, 5, 4, 3, white);                    // 白嘴筒
  P(0, 5, 1, 1, ink);                      // 鼻子
  P(4, 2, 1, 4, white);                    // 额头白纹
  P(3, 4, 1, 1, ink);                      // 眼睛
  P(1, 7, 2, 1, '#e98a8a');                // 舌头
  // 大立耳
  P(5, 0, 2, 2, tan); P(6, -1 + 1, 1, 1, dark); P(5, 1, 1, 1, '#f2b5a8');
  P(2, 0, 2, 2, tan); P(2, 1, 1, 1, '#f2b5a8');
  return c;
}

export function catSprite(frame) {
  const [c, g] = mk(14, 11);
  const P = painter(g);
  P(2, 4, 9, 5, '#e8973c'); P(3, 8, 7, 1, '#f4e6d0'); P(1, 8, 2, 2, '#e8973c'); P(9, 8, 2, 2, '#e8973c');
  P(8, 1, 5, 5, '#e8973c'); P(8, 0, 1, 2, '#e8973c'); P(12, 0, 1, 2, '#e8973c'); P(9, 3, 1, 1, '#222'); P(11, 3, 1, 1, '#222'); P(10, 4, 1, 1, '#f2a2bd');
  P(4, 4, 1, 3, '#c97a28'); P(6, 4, 1, 3, '#c97a28');
  if (frame) { P(0, 2, 1, 3, '#e8973c'); P(1, 4, 1, 1, '#e8973c'); } else { P(0, 5, 2, 1, '#e8973c'); P(0, 4, 1, 1, '#e8973c'); }
  return c;
}
