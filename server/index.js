// 青石村服务端入口
import express from 'express';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { data, load, save, saveNow } from './db.js';
import { newId, getSessionPlayer, createSession, dropSessions, adminLogin, adminLogout, isAdmin, initAdmin } from './auth.js';
import { createWorld } from './world.js';
import { createAI } from './npcAi.js';
import { charById } from '../shared/characters.js';
import { SPAWN } from '../shared/map.js';
import { own } from './own.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const page = (name) => path.join(ROOT, 'public', name);

load();
initAdmin();
const app = express();
// 只信任本机和内网里的反向代理（Caddy、cloudflared）给的 X-Forwarded-For。
// 以前是「信任 1 跳」：直接连到 Node 的人自己带一个 X-Forwarded-For: 127.0.0.1 就能冒充本机。
app.set('trust proxy', 'loopback, uniquelocal');
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
});
// 管理页只给本机 / 内网 / Tailscale 用：要求访问者的 IP 确实是内网地址，而且请求不是经 Cloudflare 来的。
// 以前只看有没有 Cf-Connecting-Ip 头，绕开 Cloudflare 直连服务器 IP 就没有这个头，管理页照样能打开。
// 想放开公网访问可设 ADMIN_PUBLIC=1。
const INTERNAL = new net.BlockList();
for (const [a, n] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['100.64.0.0', 10]]) INTERNAL.addSubnet(a, n, 'ipv4'); // 100.64/10：Tailscale
for (const [a, n] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]]) INTERNAL.addSubnet(a, n, 'ipv6'); // fc00::/7 含 Tailscale 的 fd7a:115c:a1e0::/48
function isInternal(ip = '') {
  ip = ip.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  const v = net.isIP(ip);
  return v ? INTERNAL.check(ip, v === 4 ? 'ipv4' : 'ipv6') : false;
}
const ADMIN_PATH = /^\/+(admin|api\/+admin)/i;
app.use((req, res, next) => {
  if (process.env.ADMIN_PUBLIC === '1' || (!req.headers['cf-connecting-ip'] && isInternal(req.ip))) return next();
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
  const inv = own(data.invites, req.params.token);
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
  const inv = own(data.invites, req.params.token);
  if (!inv || inv.status !== 'unused') return res.json({ status: 'invalid' });
  const p = inv.playerId && data.players[inv.playerId];
  res.json(p ? { status: 'returning', name: p.name, charId: p.charId } : { status: 'new' });
});

app.post('/api/join', (req, res) => {
  const { token, charId } = req.body || {};
  const inv = own(data.invites, token);
  if (!inv || inv.status !== 'unused') return res.status(403).json({ error: '邀请码无效或已被使用' });

  let p = inv.playerId && data.players[inv.playerId];
  if (!p) {
    const name = String(req.body.name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    if (name.length < 1 || name.length > 8) return res.status(400).json({ error: '名字需要 1–8 个字' });
    if (Object.values(data.players).some((o) => o.name === name)) return res.status(400).json({ error: '这个名字已经有人用了' });
    if (!own(charById, charId)) return res.status(400).json({ error: '请选择角色' });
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
  const r = adminLogin(String(req.body?.key || ''), req, res);
  if (r.ok) res.json({ ok: true });
  else res.status(r.status).json({ error: r.error });
});
app.post('/api/admin/logout', (req, res) => {
  adminLogout(req, res);
  res.json({ ok: true });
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
  const inv = own(data.invites, req.params.token);
  if (!inv) return res.status(404).json({ error: '不存在' });
  const pid = inv.playerId;
  switch (req.params.action) {
    case 'revoke': // 作废：踢下线，永久不能再用
      inv.status = 'revoked';
      if (pid) { world.kick(pid, '你的邀请已被作废'); dropSessions(pid); }
      break;
    case 'reset': // 重置绑定：保留角色，可用同一二维码在新设备登录
      if (inv.status === 'revoked') return res.status(400).json({ error: '已作废的邀请不能重置' });
      inv.status = 'unused';
      if (pid) { world.kick(pid, '你的账号已在新设备重新绑定'); dropSessions(pid); }
      break;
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
  if (!own(data.invites, req.params.token)) return res.status(404).end();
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
