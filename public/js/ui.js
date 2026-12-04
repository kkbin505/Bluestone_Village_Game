// 界面：对话框、聊天、表情、玩家菜单、名帖、茶桌小游戏、提示
import { charById } from '/shared/characters.js';
import { seatById } from '/shared/map.js';
import { CROPS, MAX_PLOTS, stage, isRipe, yieldOf, canHarvest, othersMayPickAt, dayKey, fmtDur, fmtHour } from '/shared/farm.js';
import { charSheet, FW } from './sprites.js';
import { CUR_ICON, money } from '/shared/shop.js';
import { itemOf } from '/shared/forage.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const RPS = { rock: '✊ 石头', scissors: '✌️ 剪刀', paper: '✋ 布' };
const DICE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export function createUI({ S, send, onFx, onLibrary }) {
  // ---------- 提示 ----------
  let toastTimer;
  function toast(text, ms = 2600) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- 聊天记录 ----------
  function log(parts, cls = '') {
    const box = $('chatlog');
    const line = el('div', 'line ' + cls);
    for (const [text, c] of parts) line.appendChild(el('span', c || '', text));
    box.appendChild(line);
    while (box.children.length > 40) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
    setTimeout(() => line.classList.add('old'), 12000);
  }

  // ---------- 聊天输入 ----------
  let scope = 'near';
  const scopeBtn = $('scopeBtn');
  const renderScope = () => {
    scopeBtn.textContent = S.whisperTo ? `私聊·${S.whisperTo.name}` : scope === 'all' ? '全村' : '附近';
    scopeBtn.classList.toggle('whisper', !!S.whisperTo);
  };
  scopeBtn.onclick = () => {
    if (S.whisperTo) S.whisperTo = null;
    else scope = scope === 'near' ? 'all' : 'near';
    renderScope();
    $('chatInput').focus();
  };
  function openChat(whisperTo) {
    closePanels();
    if (whisperTo) S.whisperTo = whisperTo;
    renderScope();
    $('chatbar').classList.remove('hidden');
    document.body.classList.add('chatting');
    $('chatInput').focus();
  }
  function closeChat() {
    $('chatbar').classList.add('hidden');
    document.body.classList.remove('chatting');
    $('chatInput').blur();
  }
  $('chatbar').onsubmit = (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (text) {
      if (S.whisperTo) send({ t: 'whisper', to: S.whisperTo.id, text });
      else send({ t: 'chat', text, scope });
    }
    $('chatInput').value = '';
    closeChat();
  };
  $('chatClose').onclick = closeChat;

  // ---------- 表情 ----------
  function openEmotes() {
    const p = $('emotePanel');
    if (!p.classList.contains('hidden')) return closePanels();
    closePanels();
    p.replaceChildren();
    for (const e of S.emotes) {
      const b = el('button', '', e);
      b.onclick = () => { send({ t: 'emote', e }); closePanels(); };
      p.appendChild(b);
    }
    p.classList.remove('hidden');
  }

  // ---------- 对话框 ----------
  const D = { npc: null, pages: [], page: 0, typing: null, opts: [], ai: false };
  const flagsOk = (c) => (c.if || []).every((f) => S.me.flags[f]) && !(c.not || []).some((f) => S.me.flags[f]);

  function portrait(look) {
    const cv = $('portrait');
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    if (look) g.drawImage(charSheet(look), 0, 0, FW, 14, 0, 2, 48, 42);
    else { g.font = '34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(D.npc?.kind === 'dog' ? '🐶' : '🐱', 24, 26); }
  }

  function typeText(text, done) {
    clearInterval(D.typing);
    const box = $('dtext');
    box.textContent = '';
    let i = 0;
    const chars = [...text];
    D.finish = () => { clearInterval(D.typing); D.typing = null; box.textContent = text; done?.(); };
    D.typing = setInterval(() => {
      box.textContent += chars[i++] || '';
      if (i >= chars.length) D.finish();
    }, 28);
  }

  function showOptions(opts) {
    const box = $('dopts');
    box.replaceChildren();
    for (const o of opts) {
      if (o.ai && !S.ai) continue;
      if (!flagsOk(o)) continue;
      const b = el('button', o.ai ? 'ai' : '', o.text);
      b.onclick = (e) => { e.stopPropagation(); choose(o); };
      box.appendChild(b);
    }
  }

  function openDialog(npc, nodeId) {
    closePanels();
    D.npc = npc; D.ai = false;
    $('aiForm').classList.add('hidden');
    $('dname').textContent = npc.title ? `${npc.name} · ${npc.title}` : npc.name;
    portrait(npc.look);
    const id = nodeId || (npc.entry.find(flagsOk) || npc.entry.at(-1)).go;
    const node = npc.nodes[id];
    D.pages = [].concat(typeof node.say === 'function' ? node.say(S.me, Date.now() + S.timeOffset) : node.say);
    D.page = 0;
    D.opts = node.opts || [{ text: '好', end: true }];
    // 白先生的书架：刚打开对话时，在「离开」前加一个「借书」（委托进行到哪一步都能借）
    if (!nodeId && npc.library) {
      const i = D.opts.findIndex((o) => o.end);
      D.opts = [...D.opts];
      D.opts.splice(i < 0 ? D.opts.length : i, 0, { text: '📚 借书看看', library: true });
    }
    // 开了 AI 的 NPC：刚打开对话时，自动在「离开」前面加一个「闲聊几句」（节点里已经有就不加）
    if (!nodeId && npc.ai && S.ai && !D.opts.some((o) => o.ai)) {
      const i = D.opts.findIndex((o) => o.end);
      D.opts = [...D.opts];
      D.opts.splice(i < 0 ? D.opts.length : i, 0, { text: '闲聊几句', ai: true });
    }
    $('dialog').classList.remove('hidden');
    showPage();
  }

  function openExamine(ex) {
    openDialog({ name: ex.name, title: '', look: null, entry: [{ go: 'x' }], nodes: { x: { say: ex.lines, opts: [{ text: '离开', end: true }] } } });
    portraitIcon(ex.id);
  }
  function portraitIcon(id) {
    const g = $('portrait').getContext('2d');
    g.clearRect(0, 0, 48, 48);
    g.font = '32px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText({ tree: '🌳', well: '🪣', stele: '🪨', tank: '🎋', scarecrow: '🌾', pond2: '🎣' }[id] || '❔', 24, 26);
  }

  function showPage() {
    $('dopts').replaceChildren();
    const last = D.page >= D.pages.length - 1;
    $('dmore').classList.toggle('hidden', last);
    typeText(D.pages[D.page], () => { if (last) showOptions(D.opts); });
  }

  function advance() {
    if (D.ai) return;
    if (D.typing) return D.finish();
    if (D.page < D.pages.length - 1) { D.page++; showPage(); return; }
    // 最后一页：只有一个“结束”选项时，空格直接选它
    const vis = D.opts.filter((o) => flagsOk(o) && !(o.ai && !S.ai));
    if (vis.length === 1) choose(vis[0]);
  }

  function choose(o) {
    if (o.fx) onFx?.(o.fx);
    if (o.set && !S.me.flags[o.set]) {
      S.me.flags[o.set] = true;
      send({ t: 'flag', key: o.set });
      questToast(o.set);
    }
    if (o.ai) return startAI();
    if (o.library) { closeDialog(); return onLibrary?.(); }
    if (o.act) { // 交给服务端处理（打卡、买汉堡），结果由 shopReply 显示在对话框里
      send({ t: 'shop', act: o.act });
      $('dopts').replaceChildren();
      $('dmore').classList.add('hidden');
      $('dtext').textContent = '……';
      return;
    }
    if (o.end) return closeDialog();
    if (o.go) openDialog(D.npc, o.go);
  }

  function questToast(flag) {
    const m = {
      cat_quest: '📜 接下委托：帮桂花婶找猫「团子」', cat_found: '🐱 找到了团子！带它回桂花婶那儿吧', cat_done: '✅ 委托完成：团子回家了',
      book_taken: '📜 接下委托：替白先生送书给何郎中', book_delivered: '📖 书已送到，回去告诉白先生吧', book_done: '✅ 委托完成：送书',
      riddle2: '🎉 小豆子的谜语全部猜中！',
    }[flag];
    if (m) toast(m, 3500);
  }

  function startAI() {
    D.ai = true;
    $('dmore').classList.add('hidden');
    $('dtext').textContent = `（想跟${D.npc.name}聊些什么？）`;
    const back = el('button', '', '返回');
    back.onclick = (e) => { e.stopPropagation(); openDialog(D.npc); };
    const bye = el('button', '', '告辞');
    bye.onclick = (e) => { e.stopPropagation(); closeDialog(); };
    $('dopts').replaceChildren(back, bye);
    $('aiForm').classList.remove('hidden');
    $('aiInput').focus();
  }
  $('aiForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('aiInput').value.trim();
    if (!text || D.waiting) return;
    $('aiInput').value = '';
    D.waiting = true;
    $('dtext').textContent = `你：${text}\n\n${D.npc.name}：……`;
    send({ t: 'ai', npc: D.npc.id, text });
  };
  function shopReply(m) {
    S.me.coins = m.coins;
    if (m.bag) S.me.bag = m.bag;
    if (m.ok && m.act !== 'burger') toast(`${CUR_ICON} 现在有 ${money(m.coins)}`);
    if (D.npc?.id !== m.npc) return;
    D.pages = [m.text];
    D.page = 0;
    D.opts = D.npc.nodes.start.opts;
    showPage();
  }

  function aiReply(m) {
    D.waiting = false;
    if (!D.ai || D.npc?.id !== m.npc) return;
    const prev = $('dtext').textContent.split('\n\n')[0];
    typeText(`${prev}\n\n${D.npc.name}：${m.text}`);
    $('aiInput').focus();
  }

  function closeDialog() {
    clearInterval(D.typing); D.typing = null;
    D.npc = null; D.ai = false; D.waiting = false;
    $('dialog').classList.add('hidden');
    $('aiInput').blur();
  }
  $('dialog').addEventListener('click', (e) => { if (e.target.closest('#dopts, #aiForm, #dclose')) return; advance(); });
  $('dclose').onclick = (e) => { e.stopPropagation(); closeDialog(); };

  // ---------- 玩家菜单与名帖 ----------
  function openPlayerMenu(p) {
    closePanels();
    const m = $('menu');
    m.replaceChildren(el('div', 'title', p.name));
    const add = (text, fn) => { const b = el('button', '', text); b.onclick = () => { closePanels(); fn(); }; m.appendChild(b); };
    add('👋 打招呼', () => send({ t: 'emote', e: '👋' }));
    add('🙏 作揖', () => send({ t: 'emote', e: '🙏' }));
    add('💬 私聊', () => openChat({ id: p.id, name: p.name }));
    add('📜 查看名帖', () => openCard(p));
    m.classList.remove('hidden');
  }

  function openCard(p) {
    closePanels();
    const isMe = p.id === S.me.id;
    const c = charById[p.charId];
    const box = $('card');
    box.replaceChildren();
    const inner = el('div', 'card');
    const cv = el('canvas'); cv.width = 64; cv.height = 96;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(charSheet(c.look), 0, 0, 16, 24, 0, 0, 64, 96);
    inner.appendChild(cv);
    const info = el('div', 'info');
    info.appendChild(el('h3', '', p.name));
    info.appendChild(el('div', 'role', `${c.title} —— ${c.desc}`));
    const st = p.stats || { w: 0, l: 0, d: 0 };
    info.appendChild(el('div', 'stats', `茶桌战绩：胜 ${st.w} · 负 ${st.l} · 平 ${st.d}`));
    const hv = Object.entries(p.harvest || {}).filter(([k, n]) => CROPS[k] && n > 0);
    info.appendChild(el('div', 'stats', `菜园收成：${hv.length ? hv.map(([k, n]) => `${CROPS[k].icon}×${n}`).join(' ') : '还没有'}`));
    info.appendChild(el('div', 'stats', (isMe ? `钱袋：${CUR_ICON} ${money(S.me.coins || 0)} · ` : '') + `吃过汉堡：🍔 ${p.burgers || 0} 个 · 钓到鱼：🐟 ${p.caught || 0} 条`));
    if (isMe) {
      const bag = Object.entries(S.me.bag || {}).filter(([k, n]) => itemOf(k) && n > 0);
      info.appendChild(el('div', 'stats', `背篓：${bag.length ? bag.map(([k, n]) => `${itemOf(k).icon}${itemOf(k).name}×${n}`).join(' ') : '空的'}`));
    }
    if (isMe) {
      const f = el('form', 'sign');
      const inp = el('input'); inp.maxLength = 30; inp.placeholder = '写一句签名…'; inp.value = p.sign || '';
      const b = el('button', '', '保存');
      f.append(inp, b);
      f.onsubmit = (e) => { e.preventDefault(); send({ t: 'sign', text: inp.value }); S.me.sign = inp.value.trim(); toast('签名已保存'); closePanels(); };
      info.appendChild(f);
      const done = Object.keys(S.me.flags).length;
      info.appendChild(el('div', 'stats', `已触发剧情：${done} 个`));
    } else {
      info.appendChild(el('div', 'signText', p.sign ? `「${p.sign}」` : '（这个人很懒，什么都没写）'));
      const row = el('div', 'row');
      const w = el('button', '', '💬 私聊'); w.onclick = () => openChat({ id: p.id, name: p.name });
      row.append(w);
      info.appendChild(row);
    }
    inner.appendChild(info);
    const x = el('button', 'x', '✕'); x.onclick = closePanels;
    inner.appendChild(x);
    box.appendChild(inner);
    box.classList.remove('hidden');
  }
  $('card').addEventListener('click', (e) => { if (e.target.id === 'card') closePanels(); });

  // ---------- 菜园 ----------
  function openPlot(spot) {
    closePanels();
    const F = S.farm, now = Date.now() + S.timeOffset, today = dayKey(now);
    const pl = F.plots[spot.id];
    const m = $('menu');
    const add = (text, fn, disabled) => {
      const b = el('button', '', text);
      b.disabled = !!disabled;
      b.onclick = () => { closePanels(); fn(); };
      m.appendChild(b);
      return b;
    };
    const line = (text) => m.appendChild(el('div', 'info', text));
    if (!pl) {
      m.replaceChildren(el('div', 'title', '🌱 空菜畦'));
      const mine = Object.values(F.plots).filter((q) => q.owner === S.me.id).length;
      line(`种下后 ${fmtDur(F.grow)}成熟。每天${fmtHour(F.waterHour)}竹管会自动浇水；亲手浇水的日子越多，收得越多。`);
      if (mine >= MAX_PLOTS) line(`你已经种了 ${MAX_PLOTS} 块地，先收了再种吧。`);
      const grid = el('div', 'grid');
      for (const [k, c] of Object.entries(CROPS)) {
        const b = el('button', '', `${c.icon} ${c.name}`);
        b.disabled = mine >= MAX_PLOTS;
        b.onclick = () => { closePanels(); send({ t: 'farm_plant', plot: spot.id, crop: k }); };
        grid.appendChild(b);
      }
      m.appendChild(grid);
    } else {
      const c = CROPS[pl.crop];
      const mineP = pl.owner === S.me.id;
      m.replaceChildren(el('div', 'title', `${c.icon} ${mineP ? '我' : pl.ownerName}的${c.name}`));
      const st = stage(pl, now, F.grow);
      const handN = Math.min(3, (pl.hand || []).length);
      if (isRipe(pl, now, F.grow)) {
        line(`熟了！能收 ${yieldOf(pl)} ${c.unit}（亲手浇水 ${handN} 天）。`);
        if (canHarvest(pl, S.me.id, now, F.grow)) add('🧺 采摘', () => send({ t: 'farm_harvest', plot: spot.id }));
        else line(`等 ${pl.ownerName} 来摘。再过 ${fmtDur(othersMayPickAt(pl, F.grow) - now)} 还没人摘的话，你可以帮忙收。`);
      } else {
        line(`${['刚种下', '发芽了', '长叶子了'][st]}，还要 ${fmtDur(pl.planted + F.grow - now)}成熟。`);
        const handToday = (pl.hand || []).includes(today);
        const wet = pl.wet === today || F.autoDay === today;
        line(handToday ? '💧 今天已经亲手浇过水了。' : wet ? '💧 竹管今天已经浇过了，再亲手浇一遍能多收一点。' : `🏜️ 今天还没浇水（${fmtHour(F.waterHour)}竹管会自动浇）。`);
        line(`现在能收 ${yieldOf(pl)} ${c.unit}（亲手浇水 ${handN} 天，最多 +3）。`);
        add(mineP ? '💧 浇水' : `💧 帮 ${pl.ownerName} 浇水`, () => send({ t: 'farm_water', plot: spot.id }), handToday);
      }
    }
    add('离开', () => {});
    m.classList.remove('hidden');
  }

  // ---------- 茶桌小游戏 ----------
  const G = { state: 'idle', type: null, my: null };
  function tableInfo() {
    const seat = S.me.seat && seatById[S.me.seat];
    if (!seat?.table) return null;
    const other = Object.values(seatById).find((s) => s.table === seat.table && s.id !== seat.id);
    const oppId = S.seats.get(other.id);
    return { seat, opp: oppId ? S.others.get(oppId) : null };
  }
  function gamePanel(build) {
    const p = $('gamePanel');
    p.replaceChildren(el('div', 'title', '🍵 茶桌'));
    build(p);
    p.classList.remove('hidden');
  }
  const btn = (text, fn, cls = '') => { const b = el('button', cls, text); b.onclick = fn; return b; };

  function refreshGame() {
    const info = tableInfo();
    if (!info) { G.state = 'idle'; $('gamePanel').classList.add('hidden'); return; }
    if (G.state !== 'idle') return;
    gamePanel((p) => {
      if (!info.opp) { p.appendChild(el('div', 'msg', '等待有人坐到对面…')); return; }
      p.appendChild(el('div', 'msg', `对面是 ${info.opp.name}`));
      const row = el('div', 'row');
      row.append(btn('✊ 猜拳', () => send({ t: 'game_invite', game: 'rps' })), btn('🎲 掷骰', () => send({ t: 'game_invite', game: 'dice' })));
      p.appendChild(row);
    });
  }

  function playButtons(p) {
    const row = el('div', 'row');
    if (G.type === 'rps') {
      for (const [k, label] of Object.entries(RPS)) row.appendChild(btn(label, () => { G.my = k; send({ t: 'game_move', move: k }); waitMsg(); }));
    } else row.appendChild(btn('🎲 掷！', () => { send({ t: 'game_move', move: 'roll' }); waitMsg(); }, 'big'));
    p.appendChild(row);
  }
  function waitMsg() {
    gamePanel((p) => p.appendChild(el('div', 'msg', G.oppReady ? '揭晓中…' : '已出手，等对方…')));
  }

  function onGame(m) {
    const name = m.type === 'rps' ? '猜拳' : '掷骰子';
    switch (m.ev) {
      case 'error': toast(m.msg); break;
      case 'waiting':
        G.state = 'waiting';
        gamePanel((p) => p.appendChild(el('div', 'msg', `已邀请 ${m.to} 来一局${name}，等待回应…`)));
        break;
      case 'invite':
        G.state = 'invited';
        gamePanel((p) => {
          p.appendChild(el('div', 'msg', `${m.from} 邀你来一局${name}！`));
          const row = el('div', 'row');
          row.append(btn('接受', () => send({ t: 'game_accept' })), btn('婉拒', () => send({ t: 'game_decline' })));
          p.appendChild(row);
        });
        break;
      case 'start':
        Object.assign(G, { state: 'play', type: m.type, players: m.players, oppReady: false });
        gamePanel((p) => { p.appendChild(el('div', 'msg', m.type === 'rps' ? '三局两胜，出招吧！' : '各掷两颗骰子，点大者胜！')); playButtons(p); });
        break;
      case 'opp_ready':
        G.oppReady = true;
        if (G.state === 'play') toast('对方已出手');
        break;
      case 'round': {
        G.oppReady = false;
        const oppId = Object.keys(m.moves || m.dice).find((id) => id !== S.me.id);
        const res = m.winner == null ? '平局' : m.winner === S.me.id ? '你赢了这局' : '对方赢了这局';
        let text;
        if (m.moves) text = `你出 ${RPS[m.moves[S.me.id]]}，对方出 ${RPS[m.moves[oppId]]} —— ${res}（${m.score[S.me.id]} : ${m.score[oppId]}）`;
        else { const a = m.dice[S.me.id], b = m.dice[oppId]; text = `你：${DICE[a[0]]}${DICE[a[1]]}=${a[0] + a[1]}　对方：${DICE[b[0]]}${DICE[b[1]]}=${b[0] + b[1]}`; }
        G.lastRound = text;
        gamePanel((p) => { p.appendChild(el('div', 'msg', text)); if (m.moves) playButtons(p); });
        break;
      }
      case 'end': {
        const res = m.winner == null ? '🤝 平局！' : m.winner === S.me.id ? '🏆 你赢了！' : '😅 惜败，再来一局？';
        gamePanel((p) => { if (G.lastRound) p.appendChild(el('div', 'msg small', G.lastRound)); p.appendChild(el('div', 'msg big', res)); });
        G.state = 'done'; G.lastRound = null;
        setTimeout(() => { if (G.state === 'done') { G.state = 'idle'; refreshGame(); } }, 3500);
        break;
      }
      case 'abort':
        toast(m.reason === 'timeout' ? '太久没动静，这局作罢' : m.reason);
        G.state = 'idle'; G.lastRound = null;
        refreshGame();
        break;
    }
  }

  // ---------- 通用 ----------
  function closePanels() {
    for (const id of ['emotePanel', 'menu', 'card']) $(id).classList.add('hidden');
  }
  function closeAll() { closePanels(); closeDialog(); closeChat(); }
  const busy = () => !$('dialog').classList.contains('hidden') || !$('card').classList.contains('hidden');

  $('btnChat').onclick = () => ($('chatbar').classList.contains('hidden') ? openChat() : closeChat());
  $('btnEmote').onclick = openEmotes;
  $('meBtn').onclick = () => openCard(S.me);

  return { toast, log, openChat, openDialog, openExamine, openPlot, advance, aiReply, shopReply, openPlayerMenu, openCard, onGame, refreshGame, closeAll, busy, dialogOpen: () => !!D.npc };
}
