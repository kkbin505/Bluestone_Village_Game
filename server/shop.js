// 汉堡铺：打卡领铜钱、花铜钱吃汉堡
import { npcById } from '../shared/npcs.js';
import { dayKey } from '../shared/farm.js';
import { DAILY_COINS, BURGER_PRICE, SHOP_REACH } from '../shared/shop.js';
import { save } from './db.js';

const LINES = [
  '刚出锅的汉堡，趁热吃！',
  '多加了一片菜园里的生菜，客官尝尝。',
  '小心烫！肉饼是我一大早现剁的。',
  '吃饱了才有力气去观日崖看落日。',
];

export function createShop({ broadcast, sendProfile }) {
  return function handle(c, m) {
    const npc = npcById.burger;
    const p = c.p;
    const reply = (ok, text, extra) => c.send({ t: 'shop', act: m.act, ok, text, coins: p.coins || 0, checkin: p.checkin || '', ...extra });
    if (Math.hypot(npc.x - c.x, npc.y - c.y) > SHOP_REACH) return reply(false, '（离柜台太远了，走近一点吧）');
    const today = dayKey(Date.now());
    p.coins ||= 0;

    if (m.act === 'checkin') {
      if (p.checkin === today) return reply(false, `客官今天已经打过卡啦，明天再来！钱袋里还有 ${p.coins} 个铜钱。`);
      p.checkin = today;
      p.coins += DAILY_COINS;
      save();
      sendProfile(c);
      return reply(true, `打卡成功！这 ${DAILY_COINS} 个铜钱您收好。现在钱袋里有 ${p.coins} 个铜钱。`, { gained: DAILY_COINS });
    }
    if (m.act === 'burger') {
      if (p.coins < BURGER_PRICE) {
        return reply(false, p.checkin === today
          ? '哎呀，客官的铜钱花光啦。明天再来打卡，我给您留个最大的！'
          : `客官钱袋空空呀。先打个卡，送您 ${DAILY_COINS} 个铜钱！`);
      }
      p.coins -= BURGER_PRICE;
      p.burgers = (p.burgers || 0) + 1;
      save();
      sendProfile(c);
      broadcast({ t: 'emote', id: p.id, e: '🍔' });
      const line = LINES[Math.floor(Math.random() * LINES.length)];
      return reply(true, `${line}（这是您吃的第 ${p.burgers} 个汉堡，还剩 ${p.coins} 个铜钱）`, { ate: true });
    }
  };
}
