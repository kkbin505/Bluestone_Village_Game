// 简单的 JSON 文件存储：invites / players / sessions
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
const FILE = path.join(DATA_DIR, 'db.json');

export const data = { invites: {}, players: {}, sessions: {} };

export function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    Object.assign(data, raw);
  }
  console.log(`[db] ${FILE}：${Object.keys(data.invites).length} 个邀请，${Object.keys(data.players).length} 名玩家`);
}

let timer = null;
export function save() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; saveNow(); }, 500);
}

export function saveNow() {
  if (timer) { clearTimeout(timer); timer = null; }
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, FILE);
}
