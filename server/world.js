// 在线世界：WebSocket 连接、移动校验、聊天、表情、座位、小游戏、NPC AI
import { WebSocketServer } from 'ws';
import { isBlocked, SPAWN, seatById, TILE } from '../shared/map.js';
import { FLAGS, npcById } from '../shared/npcs.js';
import { data, save } from './db.js';
import { getSessionPlayer } from './auth.js';
import { createMinigames } from './minigame.js';
import { createFarm } from './farm.js';

export const EMOTES = ['👋', '🙏', '😄', '❤️', '😳', '💢', '❓', '🎵', '🍵', '💤'];
const NEAR = 15 * TILE;
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

export function createWorld(server, { ai }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const online = new Map();    // playerId -> conn
  const seatOwner = new Map(); // seatId -> playerId

  const pub = (c) => ({ id: c.p.id, name: c.p.name, charId: c.p.charId, sign: c.p.sign, stats: c.p.stats, harvest: c.p.harvest, x: c.x, y: c.y, dir: c.dir, moving: c.moving, seat: c.seat, status: c.status });
  const broadcast = (msg, except) => {
    const s = JSON.stringify(msg);
    for (const c of online.values()) if (c !== except && c.ws.readyState === 1) c.ws.send(s);
  };
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= NEAR;

  const games = createMinigames({
    getConn: (id) => online.get(id),
    seatOwner,
    broadcast,
    onResult(g, winner) {
      const pa = data.players[g.a], pb = data.players[g.b];
      for (const p of [pa, pb]) {
        p.stats ||= { w: 0, l: 0, d: 0 };
        if (!winner) p.stats.d++; else if (p.id === winner) p.stats.w++; else p.stats.l++;
        broadcast({ t: 'profile', id: p.id, sign: p.sign, stats: p.stats, harvest: p.harvest });
      }
      save();
      const name = games.NAMES[g.type];
      const text = winner
        ? `${data.players[winner].name} 在${name}中赢了 ${data.players[winner === g.a ? g.b : g.a].name}！`
        : `${pa.name} 与 ${pb.name} ${name}打成平手`;
      broadcast({ t: 'game_public', table: g.table, a: g.a, b: g.b, winner, text });
    },
  });

  const farm = createFarm({ broadcast, getConn: (id) => online.get(id) });

  server.on('upgrade', (req, socket, head) => {
    const reject = (code) => { socket.write(`HTTP/1.1 ${code}\r\n\r\n`); socket.destroy(); };
    if (new URL(req.url, 'http://x').pathname !== '/ws') return reject('404 Not Found');
    const origin = req.headers.origin;
    if (origin) {
      try { if (new URL(origin).host !== req.headers.host) return reject('403 Forbidden'); } catch { return reject('403 Forbidden'); }
    }
    const p = getSessionPlayer(req);
    if (!p) return reject('401 Unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => onConnect(ws, p));
  });

  function freeSeat(c) {
    if (!c.seat) return;
    games.leave(c);
    seatOwner.delete(c.seat);
    c.seat = null;
  }

  function onConnect(ws, p) {
    const old = online.get(p.id);
    if (old) { old.replaced = true; old.ws.close(4002, '已在别处登录'); cleanup(old, false); }

    let x = p.x ?? SPAWN.x, y = p.y ?? SPAWN.y;
    if (isBlocked(x, y)) ({ x, y } = SPAWN);
    const c = {
      ws, p, x, y, dir: p.dir ?? 3, moving: false, seat: null, status: '', dirty: false,
      lastMove: Date.now(), lastChat: 0, lastEmote: 0, bucket: 40, bucketAt: Date.now(),
      send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)),
    };
    online.set(p.id, c);
    p.lastSeen = Date.now();

    c.send({
      t: 'welcome', time: Date.now(), ai: ai.enabled, emotes: EMOTES,
      farm: farm.snapshot(),
      you: { id: p.id, name: p.name, charId: p.charId, sign: p.sign, stats: p.stats, harvest: p.harvest, flags: p.flags || {}, x, y, dir: c.dir },
      players: [...online.values()].filter((o) => o !== c).map(pub),
    });
    if (!old) broadcast({ t: 'join', p: pub(c) }, c);
    else broadcast({ t: 'state', ps: [[p.id, x, y, c.dir, 0]] }, c);

    ws.on('message', (buf) => {
      // 令牌桶限流：每秒补 20 条，上限 40
      const now = Date.now();
      c.bucket = Math.min(40, c.bucket + ((now - c.bucketAt) / 1000) * 20);
      c.bucketAt = now;
      if (c.bucket < 1) return;
      c.bucket--;
      let m;
      try { m = JSON.parse(buf); } catch { return; }
      if (m && typeof m.t === 'string') handle(c, m).catch((e) => console.error('[ws]', e));
    });
    ws.on('close', () => { if (!c.replaced) cleanup(c, true); });
  }

  function cleanup(c, announce) {
    freeSeat(c);
    Object.assign(c.p, { x: Math.round(c.x), y: Math.round(c.y), dir: c.dir, lastSeen: Date.now() });
    save();
    if (online.get(c.p.id) === c) online.delete(c.p.id);
    if (announce) broadcast({ t: 'leave', id: c.p.id });
  }

  async function handle(c, m) {
    const now = Date.now();
    switch (m.t) {
      case 'move': {
        if (c.seat) return;
        const x = +m.x, y = +m.y;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const dt = Math.min(1, Math.max(0.05, (now - c.lastMove) / 1000));
        c.lastMove = now;
        if (Math.hypot(x - c.x, y - c.y) > 90 * dt + 12 || isBlocked(x, y)) {
          c.send({ t: 'correct', x: c.x, y: c.y });
          return;
        }
        c.x = x; c.y = y;
        c.dir = [0, 1, 2, 3].includes(m.dir) ? m.dir : c.dir;
        c.moving = !!m.moving;
        c.dirty = true;
        return;
      }
      case 'chat': {
        const text = clean(m.text, 100);
        if (!text || now - c.lastChat < 700) return;
        c.lastChat = now;
        const msg = { t: 'chat', id: c.p.id, name: c.p.name, text, scope: m.scope === 'all' ? 'all' : 'near' };
        if (msg.scope === 'all') broadcast(msg);
        else for (const o of online.values()) if (near(o, c)) o.send(msg);
        return;
      }
      case 'whisper': {
        const text = clean(m.text, 100);
        const to = online.get(m.to);
        if (!text || now - c.lastChat < 700) return;
        c.lastChat = now;
        if (!to) return c.send({ t: 'sys', text: '对方不在线' });
        const msg = { t: 'whisper', from: c.p.id, fromName: c.p.name, to: to.p.id, toName: to.p.name, text };
        to.send(msg);
        if (to !== c) c.send(msg);
        return;
      }
      case 'emote': {
        if (!EMOTES.includes(m.e) || now - c.lastEmote < 600) return;
        c.lastEmote = now;
        broadcast({ t: 'emote', id: c.p.id, e: m.e });
        return;
      }
      case 'sit': {
        const s = seatById[m.seat];
        if (!s || c.seat || seatOwner.has(s.id)) return c.send({ t: 'sys', text: '这个位置有人了' });
        if (Math.hypot(s.x - c.x, s.y - c.y) > 40) return;
        seatOwner.set(s.id, c.p.id);
        Object.assign(c, { seat: s.id, x: s.x, y: s.y, dir: s.dir, moving: false });
        broadcast({ t: 'seat', id: c.p.id, seat: s.id, x: s.x, y: s.y, dir: s.dir });
        return;
      }
      case 'stand': {
        if (!c.seat) return;
        freeSeat(c);
        c.lastMove = now;
        broadcast({ t: 'seat', id: c.p.id, seat: null, x: c.x, y: c.y, dir: c.dir });
        return;
      }
      case 'sign': {
        c.p.sign = clean(m.text, 30);
        save();
        broadcast({ t: 'profile', id: c.p.id, sign: c.p.sign, stats: c.p.stats, harvest: c.p.harvest });
        return;
      }
      case 'status': { // 'game' = 正在玩游戏机
        const s = m.s === 'game' ? 'game' : '';
        if (s === (c.status || '')) return;
        c.status = s;
        broadcast({ t: 'status', id: c.p.id, s });
        return;
      }
      case 'flag': {
        if (!FLAGS.includes(m.key)) return;
        (c.p.flags ||= {})[m.key] = true;
        save();
        return;
      }
      case 'ai': {
        const npc = npcById[m.npc];
        const text = clean(m.text, 80);
        if (!npc?.ai || !text) return;
        try {
          c.send({ t: 'ai', npc: npc.id, text: await ai.chat(c.p, npc, text) });
        } catch (e) {
          c.send({ t: 'ai', npc: npc.id, text: `（${e.message}）`, error: true });
        }
        return;
      }
      case 'farm_plant': case 'farm_water': case 'farm_harvest':
        if (c.seat) return;
        return farm.handle(c, m);
      case 'game_invite': return games.invite(c, m.game);
      case 'game_accept': return games.accept(c);
      case 'game_decline': return games.decline(c);
      case 'game_move': return games.move(c, m.move);
      case 'ping': return c.send({ t: 'pong', time: Date.now() });
    }
  }

  // 10Hz 广播位置变化
  setInterval(() => {
    const ps = [];
    for (const c of online.values()) {
      if (!c.dirty) continue;
      c.dirty = false;
      ps.push([c.p.id, Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, c.dir, c.moving ? 1 : 0]);
    }
    if (ps.length) broadcast({ t: 'state', ps });
  }, 100);

  // 定期把位置写盘
  setInterval(() => {
    for (const c of online.values()) Object.assign(c.p, { x: Math.round(c.x), y: Math.round(c.y), dir: c.dir });
    if (online.size) save();
  }, 30000);

  return {
    count: () => online.size,
    isOnline: (id) => online.has(id),
    kick(playerId, reason) {
      const c = online.get(playerId);
      if (c) { c.send({ t: 'kicked', reason }); c.ws.close(4001, 'kicked'); }
    },
  };
}
