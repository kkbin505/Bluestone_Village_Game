// 邀请码、会话 cookie、管理员校验
import crypto from 'node:crypto';
import { data, save } from './db.js';

export function newId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* 忽略坏 cookie */ }
  }
  return out;
}

function cookieStr(name, value, { maxAge, secure }) {
  let s = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`;
  if (maxAge != null) s += `; Max-Age=${maxAge}`;
  if (secure) s += '; Secure';
  return s;
}

const secureCookies = () => (process.env.PUBLIC_URL || '').startsWith('https://');

// ---------- 玩家会话 ----------
export function getSessionPlayer(req) {
  const sid = parseCookies(req.headers.cookie).xsid;
  if (!sid) return null;
  const s = data.sessions[sid];
  if (!s) return null;
  const p = data.players[s.playerId];
  if (!p) return null;
  const inv = data.invites[p.invite];
  if (!inv || inv.status !== 'bound' || inv.playerId !== p.id) return null;
  return p;
}

export function createSession(res, playerId) {
  const sid = newId(24);
  data.sessions[sid] = { playerId, created: Date.now() };
  save();
  res.append('Set-Cookie', cookieStr('xsid', sid, { maxAge: 365 * 86400, secure: secureCookies() }));
}

export function dropSessions(playerId) {
  for (const [sid, s] of Object.entries(data.sessions)) {
    if (s.playerId === playerId) delete data.sessions[sid];
  }
  save();
}

// ---------- 管理员 ----------
let adminKey = process.env.ADMIN_KEY;
if (!adminKey || adminKey.length < 8) {
  adminKey = newId(9);
  console.warn(`[auth] 未设置 ADMIN_KEY（或少于 8 位），本次临时管理密钥：${adminKey}`);
}
const adminToken = crypto.createHash('sha256').update('admin:' + adminKey).digest('hex');

function safeEqual(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function adminLogin(key, res) {
  if (!safeEqual(key, adminKey)) return false;
  res.append('Set-Cookie', cookieStr('xadmin', adminToken, { maxAge: 30 * 86400, secure: secureCookies() }));
  return true;
}

export function isAdmin(req) {
  const t = parseCookies(req.headers.cookie).xadmin;
  return !!t && safeEqual(t, adminToken);
}
