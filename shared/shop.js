// 村里的货币「金穗」：每天（北京时间）第一次进游戏送 10 金穗；汉堡铺 1 金穗一个汉堡。服务端与客户端共用
export const CUR = '金穗';
export const CUR_ICON = '🌾';
export const money = (n) => `${n} ${CUR}`;
export const DAILY_COINS = 10;
export const HARVEST_PAY = 3;  // 菜园每收一畦菜，收菜的人得 3 金穗
export const SHOP_NAME = '进进出出汉堡铺';
export const BURGER_PRICE = 1;
export const SHOP_REACH = 56; // 离掌柜多近才能买汉堡（像素）
