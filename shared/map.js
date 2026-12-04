// 青石村地图：服务端与客户端共用（碰撞判定保持一致）
export const TILE = 16;
export const W = 60;
export const H = 62;
export const GR = { GRASS: 0, PATH: 1, PLAZA: 2, WATER: 3, BRIDGE: 4, DIRT: 5, WOOD: 6, SEA: 7, SAND: 8, CLIFF: 9 };
// 海岸线：每一列从这一行起是海
export const shoreY = (x) => (x <= 6 ? 55 : x <= 16 ? 58 : x <= 23 ? 56 : x <= 42 ? 57 : 55);
// 栈桥尽头（眺望点）
export const PIER_END = { x: 37 * TILE, y: 60 * TILE - 4 };

export function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 小河左岸 x（宽 3 格），随 y 蜿蜒
export const riverX = (y) => 44 + Math.round(Math.sin(y / 5) * 1.4);

// NPC 站位（格子坐标），供地图预留空地
export const SPOTS = {
  tea: [14, 12], doc: [20, 12], teacher: [41, 12], laundry: [42, 30], story: [33, 37],
  catBamboo: [54, 7], catHome: [41, 31], fisher: [34, 55], arcade: [36, 52], burger: [23, 49],
};
export const KID_PATH = [[26, 16], [26, 20], [33, 20], [33, 16]];

export const SPAWN = { x: 30 * TILE, y: 42 * TILE + 8 };

export const map = build();
export const SEATS = map.seats;
export const seatById = Object.fromEntries(map.seats.map((s) => [s.id, s]));
export const plotById = Object.fromEntries(map.farm.map((p) => [p.id, p]));
export const fishById = Object.fromEntries(map.fishing.map((f) => [f.id, f]));

function build() {
  const ground = [], solid = [], used = [];
  for (let y = 0; y < H; y++) {
    ground.push(new Array(W).fill(GR.GRASS));
    solid.push(new Array(W).fill(false));
    used.push(new Array(W).fill(false));
  }
  const objects = [], decor = [], seats = [], examines = [], lights = [], arcades = [], farm = [], fishing = [];
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const each = (x0, y0, x1, y1, fn) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inb(x, y)) fn(x, y);
  };
  const fill = (x0, y0, x1, y1, g) => each(x0, y0, x1, y1, (x, y) => { ground[y][x] = g; used[y][x] = true; });
  const block = (x0, y0, x1, y1) => each(x0, y0, x1, y1, (x, y) => { solid[y][x] = true; used[y][x] = true; });
  const reserve = (x0, y0, x1, y1) => each(x0, y0, x1, y1, (x, y) => { used[y][x] = true; });
  const obj = (kind, tx, ty, tw = 1, th = 1, extra = {}, isSolid = true) => {
    const o = { kind, tx, ty, tw, th, ...extra };
    objects.push(o);
    if (isSolid) block(tx, ty, tx + tw - 1, ty + th - 1); else reserve(tx, ty, tx + tw - 1, ty + th - 1);
    return o;
  };
  const lantern = (tx, ty) => { obj('lantern', tx, ty); lights.push({ x: tx * TILE + 7, y: ty * TILE - 8, r: 56 }); };
  const house = (tx, ty, tw, th, style, sign) => {
    obj('house', tx, ty, tw, th, { style, sign });
    reserve(tx - 1, ty - 3, tx + tw, ty + th); // 屋顶与四周留白
    const dx = tx + Math.floor(tw / 2);
    if (style.startsWith('home')) fill(dx - 1, ty + th, dx, ty + th, GR.DIRT);
  };

  // —— 小河 ——
  for (let y = 0; y < H; y++) {
    const rx = riverX(y);
    for (let x = rx; x < rx + 3; x++) { ground[y][x] = GR.WATER; solid[y][x] = true; used[y][x] = true; }
  }
  // —— 主路（东西向）+ 木桥 ——
  fill(2, 22, 57, 23, GR.PATH);
  const bx0 = Math.min(riverX(22), riverX(23)), bx1 = Math.max(riverX(22), riverX(23)) + 2;
  each(bx0, 22, bx1, 23, (x, y) => { ground[y][x] = GR.BRIDGE; solid[y][x] = false; });
  obj('rail', bx0, 21, bx1 - bx0 + 1, 1, {}, false);
  obj('rail', bx0, 24, bx1 - bx0 + 1, 1, {}, false);
  // —— 南北主路到村口 ——
  fill(29, 24, 30, 44, GR.PATH);
  // —— 广场 ——
  fill(23, 12, 36, 21, GR.PLAZA);
  obj('bigtree', 29, 15, 2, 2);
  examines.push({ id: 'tree', x: 30 * TILE, y: 17 * TILE, name: '老槐树', lines: ['一棵三人合抱的老槐树，据说有两百岁了。', '树皮上刻着许多名字，有些已经模糊不清。也许，你也可以和朋友在这里留个念想。'] });
  obj('well', 34, 13, 2, 2);
  examines.push({ id: 'well', x: 35 * TILE, y: 15 * TILE, name: '古井', lines: ['井水清凉，倒映着天上的云。', '井沿上的绳痕很深，不知被多少人摇过辘轳。'] });
  const bench = (tx, ty, id, view = false) => {
    obj('bench', tx, ty, 2, 1, {}, false);
    seats.push({ id: id + 'a', x: tx * TILE + 8, y: (ty + 1) * TILE - 3, dir: 0, view });
    seats.push({ id: id + 'b', x: tx * TILE + 24, y: (ty + 1) * TILE - 3, dir: 0, view });
  };
  bench(24, 14, 'b1'); bench(24, 18, 'b2'); bench(34, 18, 'b3');
  lantern(23, 21); lantern(36, 21);
  for (const x of [8, 17, 41, 49, 55]) lantern(x, 21);

  // —— 茶馆 + 露台茶桌 ——
  house(6, 6, 9, 5, 'tea', '茶');
  fill(5, 11, 17, 17, GR.WOOD);
  [8, 12, 16].forEach((tx, i) => {
    const t = 't' + (i + 1);
    obj('table', tx, 14, 1, 1, { table: t });
    obj('stool', tx - 1, 14, 1, 1, {}, false);
    obj('stool', tx + 1, 14, 1, 1, {}, false);
    seats.push({ id: t + 'a', x: (tx - 1) * TILE + 8, y: 15 * TILE - 3, dir: 2, table: t, side: 'a' });
    seats.push({ id: t + 'b', x: (tx + 1) * TILE + 8, y: 15 * TILE - 3, dir: 1, table: t, side: 'b' });
  });
  lights.push({ x: 7 * TILE, y: 10 * TILE, r: 40 }, { x: 14 * TILE, y: 10 * TILE, r: 40 });
  fill(11, 18, 12, 21, GR.PATH);

  // —— 药铺 ——
  house(19, 5, 6, 5, 'med', '药');
  fill(21, 10, 22, 21, GR.PATH);
  obj('rack', 23, 11, 2, 1);
  // —— 私塾 ——
  house(37, 5, 6, 5, 'school', '学');
  fill(39, 10, 40, 21, GR.PATH);

  // —— 河东竹林 ——
  fill(52, 11, 53, 21, GR.DIRT);
  fill(50, 5, 56, 9, GR.DIRT);
  // —— 荷塘 ——
  for (let y = 28; y <= 36; y++) for (let x = 47; x <= 58; x++) {
    const dx = (x + 0.5 - 52.5) / 4.6, dy = (y + 0.5 - 32.5) / 3.6;
    if (dx * dx + dy * dy <= 1) { ground[y][x] = GR.WATER; solid[y][x] = true; used[y][x] = true; if ((x * 7 + y * 3) % 5 === 0) decor.push({ kind: 'lotus', tx: x, ty: y }); }
  }
  fill(52, 24, 53, 27, GR.DIRT);
  bench(54, 26, 'b4');

  // —— 民居 ——
  house(6, 27, 5, 4, 'home');
  house(13, 29, 5, 4, 'home2');
  house(34, 28, 5, 4, 'home');
  house(18, 36, 5, 4, 'home2');
  house(35, 36, 5, 4, 'home');
  // 菜园：三排菜畦（一格一块地，走不上去），中间是田垄；东边是自动浇水的竹管水箱
  fill(4, 34, 12, 40, GR.DIRT);
  for (const ty of [35, 37, 39]) for (let tx = 5; tx <= 11; tx++) {
    block(tx, ty, tx, ty);
    farm.push({ id: 'p' + (farm.length + 1), tx, ty, x: tx * TILE + 8, y: ty * TILE + 8 });
  }
  obj('tank', 13, 35);
  examines.push({ id: 'tank', x: 13 * TILE + 8, y: 36 * TILE + 4, name: '浇水竹管', lines: ['一只大木桶架在高处，竹管从桶底接出来，沿着每一排菜畦铺开。', '每天下午五点，水闸会自己打开，给整片菜园浇一遍水。', '旁边刻着一行小字：「勤浇的菜，收得多。」'] });
  obj('scarecrow', 13, 38);
  examines.push({ id: 'scarecrow', x: 13 * TILE + 8, y: 39 * TILE + 4, name: '稻草人', lines: ['一个戴着旧斗笠的稻草人，衣服是用补丁拼起来的。', '据说是小豆子扎的，他坚持说它叫「大将军」。'] });
  reserve(3, 33, 14, 41);

  // —— 村口牌坊 + 村碑 ——
  obj('gate', 27, 40, 6, 1, {}, false);
  block(27, 40, 27, 40); block(32, 40, 32, 40);
  obj('stele', 25, 41);
  examines.push({ id: 'stele', x: 25 * TILE + 8, y: 42 * TILE, name: '村碑', lines: ['碑上刻着三个大字：青石村。', '下面一行小字：「来者皆客，去者皆友。」'] });
  lantern(27, 38); lantern(32, 38);
  obj('stool', 34, 37, 1, 1, {}, false);

  // —— 鱼塘：村子西南角，汉堡铺西边。南岸有一条小木栈道伸进塘里 ——
  for (const [y, x0, x1] of [[45, 6, 13], [46, 4, 15], [47, 4, 15], [48, 4, 15], [49, 6, 13]]) {
    for (let x = x0; x <= x1; x++) { ground[y][x] = GR.WATER; solid[y][x] = true; used[y][x] = true; }
  }
  each(9, 48, 9, 49, (x, y) => { ground[y][x] = GR.BRIDGE; solid[y][x] = false; });
  // 钓鱼位：人站的地方 (x, y)，浮漂落在 (bx, by)，钓鱼时面朝 dir
  const fishSpot = (id, tx, ty, bx, by, dir) => {
    fishing.push({ id, x: tx * TILE + 8, y: ty * TILE + 10, bx: bx * TILE, by: by * TILE, dir });
    reserve(tx, ty, tx, ty);
  };
  fishSpot('f1', 9, 48, 9.5, 45.5, 3);   // 栈道尽头
  fishSpot('f2', 3, 47, 5.6, 47.4, 2);   // 西岸
  fishSpot('f3', 16, 47, 14.4, 47.4, 1); // 东岸
  fishSpot('f4', 12, 50, 12.5, 48.6, 3); // 南岸
  reserve(9, 50, 9, 50);
  obj('signboard', 16, 49);
  examines.push({ id: 'pond2', x: 16 * TILE + 8, y: 50 * TILE + 2, name: '鱼塘', lines: ['木牌上写着：「鱼塘。钓上来的鱼，汉堡铺王大勺按价收。」', '站在岸边或栈道尽头按「钓鱼」抛竿。浮漂一沉、头顶冒出 ❗，赶紧收竿！', '小鲫鱼 1 金穗，鲤鱼、草鱼 2 金穗，锦鲤 8 金穗。偶尔也会钓上一只破草鞋……'] });
  bench(18, 46, 'p');

  // —— 海岸（村子南边）：西边是观日崖，中间是沙滩和栈桥 ——
  for (let x = 0; x < W; x++) {
    const sy = shoreY(x);
    for (let y = sy; y < H; y++) { ground[y][x] = GR.SEA; solid[y][x] = true; used[y][x] = true; }
    if (x >= 24 && x <= 42) fill(x, sy - 4, x, sy - 1, GR.SAND);
    else if (ground[sy - 1][x] !== GR.WATER) { ground[sy - 1][x] = GR.CLIFF; solid[sy - 1][x] = true; used[sy - 1][x] = true; }
  }
  fill(29, 45, 30, 52, GR.PATH);       // 村口往南的路
  fill(10, 51, 28, 52, GR.DIRT);       // 海边小路，往西通观日崖
  fill(11, 53, 12, 53, GR.DIRT);
  fill(8, 54, 15, 56, GR.PLAZA);       // 观日崖石台
  obj('rail', 8, 56, 8, 1, {}, false);
  bench(8, 55, 'v1', true); bench(11, 55, 'v2', true); bench(14, 55, 'v3', true);
  lantern(7, 54); lantern(16, 54); lantern(20, 50); lantern(28, 50);
  obj('stele', 9, 53);
  examines.push({ id: 'cliff', x: 9 * TILE + 8, y: 54 * TILE + 4, name: '观日崖', lines: ['崖边石上刻着三个字：观日崖。', '旁边一行小字：「落霞与孤鹜齐飞，秋水共长天一色。」', '在长椅上坐下，就能好好看一场落日。'] });
  each(36, 57, 37, 59, (x, y) => { ground[y][x] = GR.BRIDGE; solid[y][x] = false; });
  obj('boat', 38, 59, 2, 1, {}, false);
  examines.push({ id: 'pier', x: PIER_END.x, y: PIER_END.y, name: '栈桥尽头', vista: true });
  for (const [x, y] of [[4, 50], [5, 53], [3, 47], [6, 48], [18, 54], [20, 54], [17, 49], [22, 48], [2, 52]]) {
    if (!used[y][x]) obj('pine', x, y);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (ground[y][x] === GR.SAND && (x * 13 + y * 7) % 11 === 0) decor.push({ kind: 'shell', tx: x, ty: y });
  }
  // —— 游艺坊：村口往南的路边，门前木台上摆着几台游戏机 ——
  house(32, 46, 8, 4, 'arcade', '游');
  fill(31, 50, 40, 52, GR.WOOD);
  [32, 34, 38, 40].forEach((x, i) => {
    obj('arcade', x, 50, 1, 1, { id: 'a' + (i + 1) });
    arcades.push({ id: 'a' + (i + 1), x: x * TILE + 8, y: 51 * TILE + 6 });
    lights.push({ x: x * TILE + 8, y: 50 * TILE - 6, r: 30 });
  });
  lights.push({ x: 34 * TILE, y: 47 * TILE, r: 40 }, { x: 39 * TILE, y: 47 * TILE, r: 40 });
  // —— 汉堡铺：在游艺坊对面、路的西边。掌柜站在门口木台上 ——
  house(20, 45, 7, 4, 'burger', '堡');
  fill(19, 49, 27, 50, GR.WOOD);
  lights.push({ x: 21 * TILE, y: 47 * TILE, r: 40 }, { x: 26 * TILE, y: 47 * TILE, r: 40 });

  // 村子与海边之间的一排树
  for (let x = 2; x < W - 2; x++) for (const y of [43, 44]) if (!used[y][x]) obj('tree', x, y, 1, 1, { v: (x + y) % 3 });

  // NPC 站位留空
  for (const [x, y] of Object.values(SPOTS)) reserve(x - 1, y - 1, x + 1, y + 1);
  for (const [x, y] of KID_PATH) reserve(x, y, x, y);
  reserve(28, 41, 31, 44);

  // —— 竹林 ——
  const rnd = mulberry(20240607);
  for (let y = 2; y <= 19; y++) for (let x = 48; x <= 57; x++) {
    if (!used[y][x] && rnd() < 0.5) obj('bamboo', x, y);
  }
  // —— 边界树 ——
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = x < 2 || y < 2 || x >= W - 2 || y >= H - 2;
    if (edge && !used[y][x]) obj('tree', x, y, 1, 1, { v: (x + y) % 3 });
  }
  // —— 零散树木、石头、花 ——
  const freeAround = (x, y) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!inb(x + i, y + j) || used[y + j][x + i]) return false;
    return true;
  };
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const r = rnd();
    if (r < 0.07 && freeAround(x, y)) obj('tree', x, y, 1, 1, { v: rnd() < 0.25 ? 3 : Math.floor(rnd() * 3) });
    else if (r < 0.08 && freeAround(x, y)) obj('rock', x, y);
    else if (r < 0.17 && !used[y][x]) decor.push({ kind: 'flower', tx: x, ty: y, c: Math.floor(rnd() * 4) });
  }

  return { ground, solid, objects, decor, seats, examines, lights, arcades, farm, fishing };
}

// 脚底碰撞盒（px, py 为脚底中心）
export function isBlocked(px, py) {
  const pts = [[px - 4, py - 5], [px + 4, py - 5], [px - 4, py - 1], [px + 4, py - 1]];
  for (const [x, y] of pts) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= W || ty >= H || map.solid[ty][tx]) return true;
  }
  return false;
}
