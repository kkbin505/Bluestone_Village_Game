// 采草药、钓鱼：物品、价格和出现概率。服务端与客户端共用
// w 是出现的权重，price 是卖出去能换多少金穗
export const HERBS = {
  mint: { name: '薄荷', icon: '🌿', price: 1, w: 5 },
  moxa: { name: '艾草', icon: '🌱', price: 1, w: 5 },
  honeysuckle: { name: '金银花', icon: '🌼', price: 2, w: 3 },
  lingzhi: { name: '灵芝', icon: '🍄', price: 5, w: 1 },
};
export const FISH = {
  crucian: { name: '小鲫鱼', icon: '🐟', price: 1, w: 45 },
  carp: { name: '鲤鱼', icon: '🐟', price: 2, w: 28 },
  grass: { name: '草鱼', icon: '🐟', price: 2, w: 15 },
  koi: { name: '锦鲤', icon: '🎏', price: 8, w: 4 },
  shoe: { name: '破草鞋', icon: '🩴', price: 0, w: 8 },
};
export const itemOf = (k) => HERBS[k] || FISH[k];

export const HERB_MAX = 8;                 // 村里同时最多长着几株草药
export const HERB_EVERY_MS = 3 * 60e3;     // 被采走后，每 3 分钟长出一株新的
export const HERB_REACH = 30;
export const FISH_BITE_MIN = 2500, FISH_BITE_MAX = 7500; // 抛竿后多久鱼咬钩（毫秒）
export const FISH_WINDOW = 1600;           // 咬钩后多久内收竿算钓到

export function pickWeighted(table, r = Math.random()) {
  const keys = Object.keys(table);
  let x = r * keys.reduce((s, k) => s + table[k].w, 0);
  for (const k of keys) { x -= table[k].w; if (x < 0) return k; }
  return keys[0];
}
