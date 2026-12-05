// 金穗：每天第一次进游戏送 10 金穗；汉堡铺花金穗吃汉堡
import { npcById } from '../shared/npcs.js';
import { dayKey } from '../shared/farm.js';
import { DAILY_COINS, BURGER_PRICE, SHOP_REACH, CUR, money } from '../shared/shop.js';
import { save } from './db.js';

const LINES = [
  '刚出锅的汉堡，趁热吃！',
  '多加了一片菜园里的生菜，客官尝尝。',
  '小心烫！肉饼是我一大早现剁的。',
  '吃饱了才有力气去观日崖看落日。',
];

export function createShop({ broadcast, sendProfile }) {
  // 每天（北京时间）第一次进游戏送 DAILY_COINS。进游戏时检查一次；一直在线的人过了零点也会收到
  function daily(c) {
    const p = c.p, today = dayKey(Date.now());
    if (p.daily === today) return;
    p.daily = today;
    p.coins = (p.coins || 0) + DAILY_COINS;
    save();
    c.send({ t: 'coins', coins: p.coins, gained: DAILY_COINS, why: 'daily' });
  }

  function handle(c, m) {
    const npc = npcById.burger;
    const p = c.p;
    const reply = (ok, text, extra) => c.send({ t: 'shop', npc: 'burger', act: m.act, ok, text, coins: p.coins || 0, ...extra });
    if (Math.hypot(npc.x - c.x, npc.y - c.y) > SHOP_REACH) return reply(false, '（离柜台太远了，走近一点吧）');
    p.coins ||= 0;
    if (m.act === 'burger') {
      // 每个汉堡都会向全村广播一次 🍔，限一下速
      const now = Date.now();
      if (now - (c.lastBurger || 0) < 1000) return reply(false, '慢点吃，别噎着，这个还没咽下去呢！');
      c.lastBurger = now;
      if (p.coins < BURGER_PRICE) return reply(false, `哎呀，客官的${CUR}不够啦。明天进村还会再领 ${money(DAILY_COINS)}，我给您留个最大的！`);
      p.coins -= BURGER_PRICE;
      p.burgers = (p.burgers || 0) + 1;
      save();
      sendProfile(c);
      broadcast({ t: 'emote', id: p.id, e: '🍔' });
      const line = LINES[Math.floor(Math.random() * LINES.length)];
      return reply(true, `${line}（这是您吃的第 ${p.burgers} 个汉堡，还剩 ${money(p.coins)}）`, { ate: true });
    }
  }

  return { handle, daily };
}
