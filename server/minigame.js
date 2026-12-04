// 茶馆双人小游戏：猜拳（三局两胜）、掷骰子（两颗比大小）。全部由服务端裁决。
import { SEATS } from '../shared/map.js';
import { own } from './own.js';

const RPS = ['rock', 'paper', 'scissors'];
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
const NAMES = { rps: '猜拳', dice: '掷骰子' };
const TIMEOUT = 30000;

export function createMinigames({ getConn, seatOwner, broadcast, onResult }) {
  const games = new Map(); // tableId -> game

  const tableOf = (conn) => conn.seat && SEATS.find((s) => s.id === conn.seat)?.table;
  const opponentOf = (conn) => {
    const t = tableOf(conn);
    if (!t) return null;
    const other = SEATS.find((s) => s.table === t && s.id !== conn.seat);
    const id = other && seatOwner.get(other.id);
    return id ? getConn(id) : null;
  };
  const send = (conn, msg) => conn?.send({ t: 'game', ...msg });
  const both = (g, msg) => { send(getConn(g.a), msg); send(getConn(g.b), msg); };
  const arm = (g) => {
    clearTimeout(g.timer);
    g.timer = setTimeout(() => end(g, null, 'timeout'), TIMEOUT);
  };

  function end(g, winner, reason) {
    clearTimeout(g.timer);
    games.delete(g.table);
    if (reason) { both(g, { ev: 'abort', reason }); return; }
    both(g, { ev: 'end', winner, score: g.score });
    onResult(g, winner);
  }

  function invite(conn, type) {
    if (!own(NAMES, type)) return;
    const t = tableOf(conn);
    if (!t) return send(conn, { ev: 'error', msg: '先在茶桌边坐下吧' });
    const opp = opponentOf(conn);
    if (!opp) return send(conn, { ev: 'error', msg: '对面还没有人' });
    if (games.has(t)) return send(conn, { ev: 'error', msg: '这一桌已经在玩了' });
    const g = { table: t, type, a: conn.p.id, b: opp.p.id, state: 'invite', moves: {}, score: { [conn.p.id]: 0, [opp.p.id]: 0 }, round: 0 };
    games.set(t, g);
    send(conn, { ev: 'waiting', type, to: opp.p.name });
    send(opp, { ev: 'invite', type, from: conn.p.name });
    arm(g);
  }

  function findGame(conn) {
    const t = tableOf(conn);
    return t ? games.get(t) : null;
  }

  function accept(conn) {
    const g = findGame(conn);
    if (!g || g.state !== 'invite' || g.b !== conn.p.id) return;
    g.state = 'play';
    g.round = 1;
    both(g, { ev: 'start', type: g.type, round: 1, players: { [g.a]: getConn(g.a).p.name, [g.b]: getConn(g.b).p.name } });
    arm(g);
  }

  function decline(conn) {
    const g = findGame(conn);
    if (g && g.state === 'invite') end(g, null, `${conn.p.name} 婉拒了邀请`);
  }

  function move(conn, m) {
    const g = findGame(conn);
    if (!g || g.state !== 'play' || g.moves[conn.p.id]) return;
    if (g.type === 'rps' && !RPS.includes(m)) return;
    if (g.type === 'dice') m = 'roll';
    g.moves[conn.p.id] = m;
    send(getConn(g.a === conn.p.id ? g.b : g.a), { ev: 'opp_ready' });
    if (!g.moves[g.a] || !g.moves[g.b]) return;

    const { a, b } = g;
    if (g.type === 'rps') {
      const ma = g.moves[a], mb = g.moves[b];
      const w = ma === mb ? null : BEATS[ma] === mb ? a : b;
      if (w) g.score[w]++;
      both(g, { ev: 'round', round: g.round, moves: { [a]: ma, [b]: mb }, winner: w, score: g.score });
      g.moves = {};
      if (g.score[a] >= 2 || g.score[b] >= 2) return end(g, g.score[a] > g.score[b] ? a : b);
      if (g.round >= 5) return end(g, g.score[a] === g.score[b] ? null : g.score[a] > g.score[b] ? a : b);
      g.round++;
      arm(g);
    } else {
      const roll = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      const da = roll(), db = roll();
      const sa = da[0] + da[1], sb = db[0] + db[1];
      const w = sa === sb ? null : sa > sb ? a : b;
      both(g, { ev: 'round', round: 1, dice: { [a]: da, [b]: db }, winner: w });
      end(g, w);
    }
  }

  // 玩家离座或断线
  function leave(conn) {
    for (const g of games.values()) {
      if (g.a === conn.p.id || g.b === conn.p.id) end(g, null, `${conn.p.name} 离开了茶桌`);
    }
  }

  return { invite, accept, decline, move, leave, NAMES };
}
