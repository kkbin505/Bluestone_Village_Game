// 青石村服务端入口
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { data, load, save, saveNow } from './db.js';
import { newId, getSessionPlayer, createSession, dropSessions, adminLogin, isAdmin } from './auth.js';
import { createWorld } from './world.js';
import { createAI } from './npcAi.js';
import { charById } from '../shared/characters.js';
import { SPAWN } from '../shared/map.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const page = (name) => path.join(ROOT, 'public', name);

load();
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
});
// 管理页只给内网（Tailscale）用：经 Cloudflare 进来的请求一律带 Cf-Connecting-Ip，看到就当公网，管理路径直接 404。
// 想放开公网访问可设 ADMIN_PUBLIC=1。
const ADMIN_PATH = /^\/+(admin|api\/+admin)/i;
app.use((req, res, next) => {
  if (process.env.ADMIN_PUBLIC === '1' || !req.headers['cf-connecting-ip']) return next();
  let p = req.path;
  try { p = decodeURIComponent(p); } catch { /* 坏编码按原样判断 */ }
  if (ADMIN_PATH.test(p)) return res.status(404).end();
  next();
});

const server = http.createServer(app);
const ai = createAI();
const world = createWorld(server, { ai });

// ---------- 页面 ----------
app.get('/', (req, res) => {
  if (!getSessionPlayer(req)) return res.redirect('/denied?r=noinvite');
  res.sendFile(page('index.html'));
});
app.get('/join/:token', (req, res) => {
  const inv = data.invites[req.params.token];
  if (!inv || inv.status === 'revoked') return res.redirect('/denied?r=invalid');
  if (inv.status === 'bound') {
    const me = getSessionPlayer(req);
    return me && me.id === inv.playerId ? res.redirect('/') : res.redirect('/denied?r=used');
  }
  res.sendFile(page('join.html'));
});
app.get('/admin', (req, res) => res.sendFile(page('admin.html')));
app.get('/denied', (req, res) => res.sendFile(page('denied.html')));

app.use('/shared', express.static(path.join(ROOT, 'shared')));
// 游艺坊用到的第三方库：FC 模拟器 JSNES（Apache-2.0）与解压 fflate（MIT）
app.use('/vendor/jsnes', express.static(path.join(ROOT, 'node_modules/jsnes/dist')));
app.use('/vendor/fflate', express.static(path.join(ROOT, 'node_modules/fflate/esm')));
app.use(express.static(path.join(ROOT, 'public'), { index: false, extensions: [] }));

// ---------- 玩家 API ----------
app.get('/api/invite/:token', (req, res) => {
  const inv = data.invites[req.params.token];
  if (!inv || inv.status !== 'unused') return res.json({ status: 'invalid' });
  const p = inv.playerId && data.players[inv.playerId];
  res.json(p ? { status: 'returning', name: p.name, charId: p.charId } : { status: 'new' });
});

app.post('/api/join', (req, res) => {
  const { token, charId } = req.body || {};
  const inv = data.invites[token];
  if (!inv || inv.status !== 'unused') return res.status(403).json({ error: '邀请码无效或已被使用' });

  let p = inv.playerId && data.players[inv.playerId];
  if (!p) {
    const name = String(req.body.name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    if (name.length < 1 || name.length > 8) return res.status(400).json({ error: '名字需要 1–8 个字' });
    if (Object.values(data.players).some((o) => o.name === name)) return res.status(400).json({ error: '这个名字已经有人用了' });
    if (!charById[charId]) return res.status(400).json({ error: '请选择角色' });
    p = {
      id: newId(8), name, charId, sign: '', invite: token,
      x: SPAWN.x, y: SPAWN.y, dir: 3, flags: {}, stats: { w: 0, l: 0, d: 0 }, created: Date.now(),
    };
    data.players[p.id] = p;
  }
  Object.assign(inv, { status: 'bound', playerId: p.id, boundAt: Date.now() });
  save();
  createSession(res, p.id);
  res.json({ ok: true });
});

// ---------- 管理 API ----------
app.post('/api/admin/login', (req, res) => {
  if (adminLogin(String(req.body?.key || ''), res)) res.json({ ok: true });
  else res.status(403).json({ error: '密钥错误' });
});
const admin = (req, res, next) => (isAdmin(req) ? next() : res.status(403).json({ error: '未登录' }));
const joinUrl = (token) => `${PUBLIC_URL}/join/${token}`;

app.get('/api/admin/invites', admin, (req, res) => {
  const list = Object.values(data.invites)
    .sort((a, b) => b.created - a.created)
    .map((i) => {
      const p = i.playerId && data.players[i.playerId];
      return { ...i, url: joinUrl(i.token), player: p ? { name: p.name, role: charById[p.charId]?.title, online: world.isOnline(p.id), lastSeen: p.lastSeen } : null };
    });
  res.json({ invites: list, online: world.count() });
});
app.post('/api/admin/invites', admin, (req, res) => {
  const note = String(req.body?.note || '').trim().slice(0, 30);
  const token = newId(16);
  data.invites[token] = { token, note, status: 'unused', playerId: null, created: Date.now() };
  save();
  res.json({ token, url: joinUrl(token) });
});
app.post('/api/admin/invites/:token/:action', admin, (req, res) => {
  const inv = data.invites[req.params.token];
  if (!inv) return res.status(404).json({ error: '不存在' });
  const pid = inv.playerId;
  switch (req.params.action) {
    case 'revoke': // 作废：踢下线，永久不能再用
      inv.status = 'revoked';
      if (pid) { world.kick(pid, '你的邀请已被作废'); dropSessions(pid); }
      break;
    case 'reset': { // 重置绑定：保留角色，换一个新二维码在新设备登录
      if (inv.status === 'revoked') return res.status(400).json({ error: '已作废的邀请不能重置' });
      if (pid) { world.kick(pid, '你的账号已在新设备重新绑定'); dropSessions(pid); }
      // 旧二维码同时作废：否则谁拿到旧链接（截图、聊天记录里的）谁就能先一步绑走这个角色，连同他的聊天记录
      const old = inv.token, token = newId(16);
      delete data.invites[old];
      Object.assign(inv, { token, status: 'unused', resetAt: Date.now() });
      data.invites[token] = inv;
      if (pid && data.players[pid]) data.players[pid].invite = token;
      if (data.adminInvite === old) data.adminInvite = token;
      save();
      return res.json({ ok: true, token, url: joinUrl(token) });
    }
    case 'delete':
      if (inv.status !== 'revoked') return res.status(400).json({ error: '请先作废再删除' });
      delete data.invites[inv.token];
      if (pid) delete data.players[pid];
      break;
    default:
      return res.status(400).json({ error: '未知操作' });
  }
  save();
  res.json({ ok: true });
});
// 村长直接进村：首次自动生成一个「村长」专用邀请和角色，之后每台已登录管理页的设备都可一键进入
app.post('/api/admin/enter', admin, (req, res) => {
  let inv = data.invites[data.adminInvite];
  if (!inv || inv.status === 'revoked' || !data.players[inv.playerId]) {
    const token = newId(16);
    const taken = new Set(Object.values(data.players).map((o) => o.name));
    let name = '村长';
    for (let n = 2; taken.has(name); n++) name = `村长${n}`;
    const p = {
      id: newId(8), name, charId: 'shusheng', sign: '', invite: token,
      x: SPAWN.x, y: SPAWN.y, dir: 3, flags: {}, stats: { w: 0, l: 0, d: 0 }, created: Date.now(),
    };
    data.players[p.id] = p;
    inv = data.invites[token] = { token, note: '村长（本人）', status: 'bound', playerId: p.id, created: Date.now(), boundAt: Date.now() };
    data.adminInvite = token;
  }
  inv.status = 'bound'; // 被「重置」过也直接恢复
  save();
  createSession(res, inv.playerId);
  res.json({ ok: true });
});
app.get('/api/admin/qr/:token', admin, async (req, res) => {
  if (!data.invites[req.params.token]) return res.status(404).end();
  const png = await QRCode.toBuffer(joinUrl(req.params.token), { width: 480, margin: 2 });
  res.type('png').send(png);
});

server.listen(PORT, () => {
  console.log(`[server] 青石村已开张：${PUBLIC_URL}`);
  console.log(`[server] 管理页：${PUBLIC_URL}/admin`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { saveNow(); process.exit(0); });
}
