// 菜园：种菜、浇水、采摘，以及每天下午 5 点的自动浇水
import { plotById } from '../shared/map.js';
import { CROPS, MAX_PLOTS, DEFAULT_GROW_MS, DEFAULT_WATER_HOUR, dayKey, bjHour, isRipe, yieldOf, canHarvest, othersMayPickAt, fmtDur } from '../shared/farm.js';
import { data, save } from './db.js';
import { HARVEST_PAY, money } from '../shared/shop.js';
import { own } from './own.js';

// 测试用：FARM_GROW_MINUTES=3 让菜 3 分钟就熟；FARM_WATER_HOUR 改自动浇水的钟点
const GROW = Number(process.env.FARM_GROW_MINUTES) > 0 ? Number(process.env.FARM_GROW_MINUTES) * 60000 : DEFAULT_GROW_MS;
const WATER_HOUR = process.env.FARM_WATER_HOUR ? Number(process.env.FARM_WATER_HOUR) : DEFAULT_WATER_HOUR;
const REACH = 36;

export function createFarm({ broadcast, profileMsg, getConn }) {
  data.farm ||= { plots: {}, autoDay: '', autoAt: 0 };
  const F = data.farm;
  // 清掉以前借原型键种下的「幽灵地块」和不存在的作物
  for (const [id, p] of Object.entries(F.plots)) if (!own(plotById, id) || !own(CROPS, p?.crop)) delete F.plots[id];

  const snapshot = () => ({ plots: F.plots, autoDay: F.autoDay, autoAt: F.autoAt, grow: GROW, waterHour: WATER_HOUR });
  const update = (id, fx, by) => broadcast({ t: 'farm_plot', id, plot: F.plots[id] || null, fx, by });
  const cropName = (p) => CROPS[p.crop].name;

  function handle(c, m) {
    const spot = own(plotById, m.plot);
    if (!spot) return;
    const err = (text) => c.send({ t: 'sys', text });
    if (Math.hypot(spot.x - c.x, spot.y - c.y) > REACH) return err('走近一点');
    const now = Date.now(), today = dayKey(now);
    const p = F.plots[spot.id];
    const me = c.p;

    switch (m.t) {
      case 'farm_plant': {
        if (!own(CROPS, m.crop)) return;
        if (p) return err('这块地已经种上了');
        const mine = Object.values(F.plots).filter((q) => q.owner === me.id).length;
        if (mine >= MAX_PLOTS) return err(`每人最多同时种 ${MAX_PLOTS} 块地，先收了再种吧`);
        F.plots[spot.id] = { crop: m.crop, owner: me.id, ownerName: me.name, planted: now, hand: [], wet: '' };
        save();
        update(spot.id, 'plant', me.id);
        broadcast({ t: 'farm_log', text: `🌱 ${me.name} 在菜园种下了${CROPS[m.crop].name}` });
        c.send({ t: 'sys', text: `🌱 种下了${CROPS[m.crop].name}，${fmtDur(GROW)}后就能收` });
        return;
      }
      case 'farm_water': {
        if (!p) return err('先种点什么吧');
        if (isRipe(p, now, GROW)) return err('已经熟了，可以摘了');
        if (p.hand.includes(today)) return err('今天已经有人亲手浇过了，明天再来吧');
        p.hand.push(today);
        p.wet = today;
        save();
        update(spot.id, 'water', me.id);
        c.send({ t: 'sys', text: `💧 浇好了！现在能收 ${yieldOf(p)} ${CROPS[p.crop].unit}` });
        if (p.owner !== me.id) {
          getConn(p.owner)?.send({ t: 'sys', text: `💧 ${me.name} 帮你的${cropName(p)}浇了水` });
          broadcast({ t: 'farm_log', text: `💧 ${me.name} 帮 ${p.ownerName} 的${cropName(p)}浇了水` });
        }
        return;
      }
      case 'farm_harvest': {
        if (!p) return;
        if (!isRipe(p, now, GROW)) return err(`还没熟，还要 ${fmtDur(p.planted + GROW - now)}`);
        if (!canHarvest(p, me.id, now, GROW)) return err(`这是 ${p.ownerName} 种的，再过 ${fmtDur(othersMayPickAt(p, GROW) - now)} 还没人摘的话，你就可以帮忙摘了`);
        const n = yieldOf(p);
        me.harvest ||= {};
        me.harvest[p.crop] = (me.harvest[p.crop] || 0) + n;
        me.coins = (me.coins || 0) + HARVEST_PAY;
        c.send({ t: 'coins', coins: me.coins, gained: HARVEST_PAY, why: 'harvest' });
        delete F.plots[spot.id];
        save();
        update(spot.id, 'harvest', me.id);
        broadcast(profileMsg(me));
        const c2 = CROPS[p.crop];
        c.send({ t: 'sys', text: `🧺 收获了 ${n} ${c2.unit}${c2.name}！还得了 ${money(HARVEST_PAY)}` });
        const whose = p.owner === me.id ? '' : `（${p.ownerName} 种的）`;
        broadcast({ t: 'farm_log', text: `🧺 ${me.name} 收了 ${n} ${c2.unit}${c2.name}${whose}` });
        if (p.owner !== me.id) getConn(p.owner)?.send({ t: 'sys', text: `🧺 你的${c2.name}熟透了没人摘，${me.name} 帮你收了` });
        return;
      }
    }
  }

  // 自动浇水：每天北京时间 WATER_HOUR 点之后浇一次（服务器那会儿没开的话，开机后补浇）
  function tick() {
    const now = Date.now(), today = dayKey(now);
    if (bjHour(now) < WATER_HOUR || F.autoDay === today) return;
    F.autoDay = today;
    F.autoAt = now;
    for (const p of Object.values(F.plots)) if (!isRipe(p, now, GROW)) p.wet = today;
    save();
    broadcast({ t: 'farm_auto', autoDay: today, autoAt: now });
    console.log(`[farm] ${today} 自动浇水`);
  }
  tick();
  setInterval(tick, 20000);

  return { handle, snapshot };
}
