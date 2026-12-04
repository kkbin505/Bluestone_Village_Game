// 按客户端发来的 key 查表时一律用它：只认表里自己的键。
// 直接写 table[key] 的话，key 为 "__proto__"、"constructor" 之类时会查到原型上的东西，绕过各种校验。
export const own = (table, key) =>
  (typeof key === 'string' || typeof key === 'number') && Object.hasOwn(table, key) ? table[key] : undefined;
