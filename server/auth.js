// 邀请码、会话 cookie、管理员校验
import crypto from 'node:crypto';
import { data, save } from './db.js';
import { own } from './own.js';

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
  const s = own(data.sessions, sid);
  if (!s) return null;
  const p = own(data.players, s.playerId);
  if (!p) return null;
  const inv = own(data.invites, p.invite);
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

// 管理会话：每次登录发一个随机令牌，服务端只存它的 sha256（data.adminSessions），30 天过期，可退出。
// 换了 ADMIN_KEY 之后，旧的管理会话全部作废。
const ADMIN_TTL = 30 * 86400e3;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();
const tokenHash = (t) => sha256(t).toString('hex');

// 启动时（db 读完后）调用一次：密钥变了就清空所有管理会话。只存加盐的 scrypt 指纹，不存密钥本身。
export function initAdmin() {
  const chk = data.adminKeyCheck;
  const same = chk?.salt && chk.hash === crypto.scryptSync(adminKey, chk.salt, 32).toString('hex');
  if (!same) {
    const salt = newId(16);
    data.adminKeyCheck = { salt, hash: crypto.scryptSync(adminKey, salt, 32).toString('hex') };
    data.adminSessions = {};
  }
  data.adminSessions ||= {};
  pruneAdmin();
  save();
}

function pruneAdmin(now = Date.now()) {
  for (const [h, s] of Object.entries(data.adminSessions)) if (!(s?.exp > now)) delete data.adminSessions[h];
}

// 登录限流：同一 IP 15 分钟内错 5 次、或全站 15 分钟内错 30 次，就先锁住
const FAIL_WINDOW = 15 * 60e3, FAIL_PER_IP = 5, FAIL_GLOBAL = 30;
const ipFails = new Map(); // ip -> [ts]
let allFails = [];

export function adminLogin(key, req, res) {
  const now = Date.now(), ip = req.ip || '?';
  const mine = (ipFails.get(ip) || []).filter((t) => now - t < FAIL_WINDOW);
  allFails = allFails.filter((t) => now - t < FAIL_WINDOW);
  if (mine.length >= FAIL_PER_IP || allFails.length >= FAIL_GLOBAL) return { status: 429, error: '尝试次数太多，请 15 分钟后再试' };

  // 比较哈希，长度固定，不泄露密钥长度
  if (!crypto.timingSafeEqual(sha256(key), sha256(adminKey))) {
    mine.push(now);
    ipFails.set(ip, mine);
    allFails.push(now);
    console.warn(`[auth] 管理密钥错误（${ip}）`);
    return { status: 403, error: '密钥错误' };
  }
  ipFails.delete(ip);
  for (const [k, list] of ipFails) if (!list.some((t) => now - t < FAIL_WINDOW)) ipFails.delete(k);

  const token = newId(32);
  pruneAdmin(now);
  data.adminSessions[tokenHash(token)] = { created: now, exp: now + ADMIN_TTL };
  save();
  res.append('Set-Cookie', cookieStr('xadmin', token, { maxAge: ADMIN_TTL / 1000, secure: secureCookies() }));
  return { ok: true };
}

export function adminLogout(req, res) {
  const t = parseCookies(req.headers.cookie).xadmin;
  if (t && own(data.adminSessions, tokenHash(t))) { delete data.adminSessions[tokenHash(t)]; save(); }
  res.append('Set-Cookie', cookieStr('xadmin', '', { maxAge: 0, secure: secureCookies() }));
}

export function isAdmin(req) {
  const t = parseCookies(req.headers.cookie).xadmin;
  if (!t) return false;
  const s = own(data.adminSessions, tokenHash(t));
  return !!s && s.exp > Date.now();
}
