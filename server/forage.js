// 采草药、钓鱼，以及把它们卖给 NPC 换金穗
import { map, W, H, TILE, GR, SPAWN, fishById } from '../shared/map.js';
import { npcById } from '../shared/npcs.js';
import { HERBS, FISH, HERB_MAX, HERB_EVERY_MS, HERB_REACH, FISH_BITE_MIN, FISH_BITE_MAX, FISH_WINDOW, pickWeighted } from '../shared/forage.js';
import { SHOP_REACH, money } from '../shared/shop.js';
import { data, save } from './db.js';
import { own } from './own.js';

// 草药能长在哪儿：从村口走得到的草地（离村口至少 4 格）
function herbTiles() {
  const seen = new Uint8Array(W * H), out = [];
  // 屋顶和树冠会挡住它们上方的几格，草药别长在那儿（看不见）
  const hidden = new Uint8Array(W * H);
  for (const o of map.objects) {
    const up = o.kind === 'house' ? 3 : ['tree', 'pine', 'bamboo', 'bigtree'].includes(o.kind) ? 2 : 1;
    for (let y = o.ty - up; y < o.ty; y++) for (let x = o.tx; x < o.tx + o.tw; x++) if (x >= 0 && y >= 0 && x < W && y < H) hidden[y * W + x] = 1;
  }
  const sx = Math.floor(SPAWN.x / TILE), sy = Math.floor(SPAWN.y / TILE);
  const q = [[sx, sy]]; seen[sy * W + sx] = 1;
  while (q.length) {
    const [x, y] = q.pop();
    if (map.ground[y][x] === GR.GRASS && !hidden[y * W + x] && Math.hypot(x - sx, y - sy) > 4) out.push([x, y]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ny * W + nx] || map.solid[ny][nx]) continue;
      seen[ny * W + nx] = 1; q.push([nx, ny]);
    }
  }
  return out;
}
const herbPos = (h) => ({ x: h.tx * TILE + 8, y: h.ty * TILE + 12 });

export function createForage({ broadcast }) {
  data.herbs ||= {};
  const H_ = data.herbs;
  const tiles = herbTiles();
  let seq = Date.now(), lastSpawn = Date.now();

  function spawn() {
    for (let tries = 0; tries < 20; tries++) {
      const [tx, ty] = tiles[Math.floor(Math.random() * tiles.length)];
      if (Object.values(H_).some((h) => Math.abs(h.tx - tx) + Math.abs(h.ty - ty) < 6)) continue; // 别挤在一起
      const id = 'h' + (++seq).toString(36);
      H_[id] = { kind: pickWeighted(HERBS), tx, ty };
      broadcast({ t: 'herb', id, herb: H_[id] });
      return;
    }
  }
  while (Object.keys(H_).length < HERB_MAX) spawn();
  save();
  setInterval(() => {
    if (Object.keys(H_).length >= HERB_MAX || Date.now() - lastSpawn < HERB_EVERY_MS) return;
    lastSpawn = Date.now();
    spawn();
    save();
  }, 15000);

  const bagAdd = (c, k) => { const b = (c.p.bag ||= {}); b[k] = (b[k] || 0) + 1; c.send({ t: 'bag', bag: b }); };

  function pickHerb(c, m) {
    const h = own(H_, m.id);
    if (!h) return;
    const pos = herbPos(h);
    if (Math.hypot(pos.x - c.x, pos.y - c.y) > HERB_REACH) return c.send({ t: 'sys', text: '走近一点' });
    if (Object.keys(H_).length >= HERB_MAX) lastSpawn = Date.now(); // 采了才开始计时长新的
    delete H_[m.id];
    bagAdd(c, h.kind);
    save();
    broadcast({ t: 'herb', id: m.id, herb: null, by: c.p.id });
    const it = HERBS[h.kind];
    c.send({ t: 'sys', text: `${it.icon} 采到一株${it.name}！拿去药铺，何郎中出 ${money(it.price)}` });
  }

  // —— 钓鱼：抛竿 → 服务端定好咬钩时间 → 咬钩后 FISH_WINDOW 内收竿才算钓到 ——
  function endFish(c) {
    if (!c.fish) return;
    clearTimeout(c.fish.timer);
    c.fish = null;
    broadcast({ t: 'fishing', id: c.p.id, spot: null });
  }
  function cast(c, m) {
    const spot = own(fishById, m.spot);
    if (!spot || c.fish || c.seat) return;
    if (Math.hypot(spot.x - c.x, spot.y - c.y) > 24) return c.send({ t: 'sys', text: '走到岸边再钓吧' });
    const delay = FISH_BITE_MIN + Math.random() * (FISH_BITE_MAX - FISH_BITE_MIN);
    const f = { spot, x: c.x, y: c.y, bite: Date.now() + delay };
    f.timer = setTimeout(() => { if (c.fish === f) c.send({ t: 'fish_bite' }); }, delay);
    c.fish = f;
    broadcast({ t: 'fishing', id: c.p.id, spot: spot.id });
  }
  function hook(c) {
    const f = c.fish;
    if (!f) return;
    endFish(c);
    const now = Date.now();
    if (now < f.bite) return c.send({ t: 'fish_res', ok: false, text: '🎣 收竿太早，鱼吓跑了。再试一次吧' });
    if (now > f.bite + FISH_WINDOW) return c.send({ t: 'fish_res', ok: false, text: '🎣 慢了一步，鱼把饵吃了就溜了' });
    const k = pickWeighted(FISH), it = FISH[k];
    bagAdd(c, k);
    c.p.caught = (c.p.caught || 0) + (it.price > 0 ? 1 : 0);
    save();
    broadcast({ t: 'emote', id: c.p.id, e: it.icon });
    c.send({ t: 'fish_res', ok: true, kind: k, text: it.price > 0 ? `🎣 钓到一条${it.name}！汉堡铺收 ${money(it.price)}` : '🎣 钓上来一只……破草鞋。' });
  }
  // 钓鱼时走开就算收竿
  function onMove(c) {
    if (c.fish && Math.hypot(c.fish.x - c.x, c.fish.y - c.y) > 6) endFish(c);
  }

  // —— 卖东西：草药卖给何郎中，鱼卖给王大勺 ——
  const SELL = {
    sell_herbs: { npc: 'doc', table: HERBS,
      none: '你背篓里没有草药呀。村里草地上偶尔会冒出几株，闪着光的就是。',
      done: (list, sum) => `${list}，老夫都收下了，这是 ${money(sum)}。多谢你跑这一趟。` },
    sell_fish: { npc: 'burger', table: FISH,
      none: '客官还没钓到鱼吧？鱼塘就在我这铺子西边。',
      done: (list, sum, junk) => (sum ? `${list}，好鱼！正好做鱼排汉堡，这是 ${money(sum)}。` : '') + (junk ? '破草鞋我可不收，帮您扔了啊。' : '') },
  };
  function sell(c, m) {
    const s = SELL[m.act], p = c.p, npc = npcById[s.npc];
    const reply = (ok, text) => c.send({ t: 'shop', npc: s.npc, act: m.act, ok, text, coins: p.coins || 0, bag: p.bag || {} });
    if (Math.hypot(npc.x - c.x, npc.y - c.y) > SHOP_REACH) return reply(false, '（走近一点吧）');
    const bag = (p.bag ||= {});
    const keys = Object.keys(bag).filter((k) => own(s.table, k) && bag[k] > 0);
    if (!keys.length) return reply(false, s.none);
    let sum = 0, junk = false;
    const parts = [];
    for (const k of keys) {
      const it = s.table[k], n = bag[k];
      if (it.price > 0) { sum += it.price * n; parts.push(`${it.name}×${n}`); } else junk = true;
      delete bag[k];
    }
    p.coins = (p.coins || 0) + sum;
    save();
    reply(true, s.done(parts.join('、'), sum, junk));
  }

  return {
    snapshot: () => H_,
    pickHerb, cast, hook, onMove, sell,
    cancel: endFish,
  };
}
