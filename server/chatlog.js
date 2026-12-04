// 聊天记录：每条消息追加一行到 data/chat.jsonl，永久保存。
// 内存里按「两个人」建索引，两人见面时把他们之间的旧对话推给双方。
// 「两人之间」= 一方说、另一方当时在接收者里（附近聊天或私聊）。全村广播只存盘，不参与回放。
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
const FILE = path.join(DATA_DIR, 'chat.jsonl');

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function createChatLog() {
  const pairs = new Map(); // pairKey -> [entry]
  let count = 0;

  function index(e) {
    if (e.scope === 'all') return;
    for (const to of e.to) {
      if (to === e.from) continue;
      const k = pairKey(e.from, to);
      let list = pairs.get(k);
      if (!list) pairs.set(k, (list = []));
      list.push(e);
    }
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) {
      if (!line) continue;
      try { index(JSON.parse(line)); count++; } catch { /* 跳过坏行 */ }
    }
  }
  console.log(`[chat] ${FILE}：${count} 条聊天记录`);
  const out = fs.createWriteStream(FILE, { flags: 'a' });
  out.on('error', (e) => console.error('[chat] 写入失败', e));

  return {
    // scope: 'near' | 'all' | 'whisper'；to: 当时收到这条消息的玩家 id
    add(from, scope, to, text) {
      const e = { ts: Date.now(), from, scope, to, text };
      out.write(JSON.stringify(e) + '\n');
      index(e);
    },
    // a 和 b 之间最近的 limit 条
    between(a, b, limit = 20) {
      return (pairs.get(pairKey(a, b)) || []).slice(-limit);
    },
  };
}
