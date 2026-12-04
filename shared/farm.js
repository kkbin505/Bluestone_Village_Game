// 菜园规则：服务端与客户端共用
// 种下后按自然时间生长 3 天（72 小时）。每天下午 5 点（北京时间）竹管自动给整片菜园浇水，
// 所以就算没人管，菜也不会渴死；亲手浇过水的日子越多，收成越好。
export const CROPS = {
  cabbage: { name: '白菜', icon: '🥬', unit: '棵' },
  carrot: { name: '胡萝卜', icon: '🥕', unit: '根' },
  tomato: { name: '番茄', icon: '🍅', unit: '个' },
  pumpkin: { name: '南瓜', icon: '🎃', unit: '个' },
};
export const MAX_PLOTS = 3;           // 每人同时最多种几块地
export const DEFAULT_GROW_MS = 72 * 3600e3;
export const DEFAULT_WATER_HOUR = 17;

const BJ = 8 * 3600e3;
export const dayKey = (t) => new Date(t + BJ).toISOString().slice(0, 10); // 北京时间的日期
export const bjHour = (t) => new Date(t + BJ).getUTCHours();

// 0 种子 / 1 发芽 / 2 长叶 / 3 成熟；空地 -1
export function stage(p, now, grow) {
  if (!p) return -1;
  const k = (now - p.planted) / grow;
  return k >= 1 ? 3 : k >= 0.5 ? 2 : k >= 0.15 ? 1 : 0;
}
export const isRipe = (p, now, grow) => !!p && now >= p.planted + grow;
// 基础 2 个，亲手浇水的每一天 +1，最多 5 个
export const yieldOf = (p) => 2 + Math.min(3, (p.hand || []).length);
// 种的人随时能摘；熟了一天（生长期的 1/3）还没人摘，谁都可以帮忙摘
export const othersMayPickAt = (p, grow) => p.planted + grow + grow / 3;
export const canHarvest = (p, who, now, grow) => isRipe(p, now, grow) && (p.owner === who || now >= othersMayPickAt(p, grow));

export const fmtHour = (h) => (h < 12 ? `上午 ${h} 点` : h === 12 ? '中午 12 点' : h < 19 ? `下午 ${h - 12} 点` : `晚上 ${h - 12} 点`);

export function fmtDur(ms) {
  if (ms < 3600e3) return `${Math.max(1, Math.ceil(ms / 60000))} 分钟`;
  const h = Math.round(ms / 3600e3);
  return h >= 24 ? `${Math.floor(h / 24)} 天${h % 24 ? ` ${h % 24} 小时` : ''}` : `${h} 小时`;
}
