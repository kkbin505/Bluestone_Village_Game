// 白先生的书架：选书、逐段读（原文 / 白话 / 对照）、白先生批注、请教白先生、段评
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const MODES = [['both', '对照'], ['orig', '原文'], ['plain', '白话']];
const ago = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return '刚刚';
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
};

export function createReader({ S, send, toast }) {
  const root = $('reader');
  const R = { book: null, i: 0, counts: [], notes: [], mode: localStorage.getItem('readMode') || 'both', asking: false, answer: null };
  let shelf = [];

  const isOpen = () => !root.classList.contains('hidden');
  function open() {
    root.classList.remove('hidden');
    R.book = null;
    renderLoading('白先生正在书架上翻找……');
    send({ t: 'lib' });
  }
  function close() {
    if (!isOpen()) return;
    root.classList.add('hidden');
    if (R.book) send({ t: 'book_close' });
    R.book = null;
    document.activeElement?.blur?.();
  }
  root.addEventListener('click', (e) => { if (e.target === root) close(); });

  function frame(title, back) {
    const card = el('div', 'rcard');
    const top = el('div', 'rtop');
    if (back) { const b = el('button', 'rback', '‹ 书架'); b.onclick = back; top.appendChild(b); }
    top.appendChild(el('h3', '', title));
    const x = el('button', 'rx', '✕'); x.title = '合上书 (Esc)'; x.onclick = close;
    top.appendChild(x);
    card.appendChild(top);
    root.replaceChildren(card);
    return card;
  }
  function renderLoading(text) { frame('📚 白先生的书架').appendChild(el('p', 'rhint', text)); }

  // ---------- 书架 ----------
  function renderShelf(reading) {
    const card = frame('📚 白先生的书架');
    card.appendChild(el('p', 'rhint', '「书非借不能读也。」看完记得常来，老夫这儿还会添新书。'));
    if (!shelf.length) card.appendChild(el('p', 'rhint', '（书架上空空的）'));
    for (const b of shelf) {
      const item = el('button', 'rbook');
      item.append(el('b', '', b.title), el('span', 'rauthor', b.author), el('span', 'rintro', b.intro));
      const at = reading[b.id];
      item.appendChild(el('span', 'rprog', at ? `读到第 ${at + 1} / ${b.secs} 段，接着读 ›` : `共 ${b.secs} 段，开始读 ›`));
      item.onclick = () => { renderLoading('翻开书……'); send({ t: 'book_open', book: b.id }); };
      card.appendChild(item);
    }
  }

  // ---------- 一段 ----------
  function go(i) {
    const n = R.book.secs.length;
    R.i = Math.max(0, Math.min(n - 1, i));
    R.notes = null; R.answer = null; R.asking = false;
    send({ t: 'book_page', book: R.book.id, i: R.i });
    renderPage();
    root.querySelector('.rbody')?.scrollTo(0, 0);
  }

  function renderPage() {
    R.$notes = R.$answer = null;
    const b = R.book, s = b.secs[R.i], n = b.secs.length;
    const card = frame(b.title, () => { send({ t: 'book_close' }); R.book = null; renderLoading('……'); send({ t: 'lib' }); });

    // 翻页条
    const nav = el('div', 'rnav');
    const prev = el('button', '', '‹ 上一段'); prev.disabled = R.i === 0; prev.onclick = () => go(R.i - 1);
    const next = el('button', '', '下一段 ›'); next.disabled = R.i === n - 1; next.onclick = () => go(R.i + 1);
    const sel = el('select');
    b.secs.forEach((x, k) => {
      const o = el('option', '', `第 ${x.n} 段${R.counts[k] ? `（💬${R.counts[k]}）` : ''}`);
      o.value = k; sel.appendChild(o);
    });
    sel.value = R.i; sel.onchange = () => go(+sel.value);
    nav.append(prev, sel, next);
    card.appendChild(nav);

    const modes = el('div', 'rmodes');
    for (const [k, label] of MODES) {
      const m = el('button', R.mode === k ? 'on' : '', label);
      m.onclick = () => { R.mode = k; localStorage.setItem('readMode', k); renderPage(); };
      modes.appendChild(m);
    }
    card.appendChild(modes);

    const body = el('div', 'rbody');
    if (R.i === 0 && (b.guide || b.people.length)) { // 第一段前面放阅读说明和人物
      const intro = el('details', 'rintro2');
      intro.appendChild(el('summary', '', '阅读说明 · 人物速览'));
      if (b.guide) intro.appendChild(el('p', '', b.guide));
      for (const p of b.people) intro.appendChild(el('p', 'rperson', p));
      intro.open = true;
      body.appendChild(intro);
    }
    if (R.mode !== 'plain') {
      if (R.mode === 'both') body.appendChild(el('div', 'rlabel', '原文'));
      for (const p of s.orig) body.appendChild(el('p', 'rorig', p));
    }
    if (R.mode !== 'orig') {
      if (R.mode === 'both') body.appendChild(el('div', 'rlabel', '白话'));
      for (const p of s.plain) body.appendChild(el('p', 'rplain', p));
    }
    if (s.notes.length) {
      const box = el('div', 'rnotes');
      box.appendChild(el('div', 'rlabel', '🎓 白先生批注'));
      for (const t of s.notes) box.appendChild(el('p', '', t));
      body.appendChild(box);
    }
    if (R.i === n - 1 && b.end) body.appendChild(el('p', 'rend', b.end));

    // 请教白先生
    if (S.ai) {
      const ask = el('div', 'rask');
      ask.appendChild(el('div', 'rlabel', '🙋 请教白先生'));
      R.$answer = el('div');
      ask.appendChild(R.$answer);
      const f = el('form', 'rform'); f.autocomplete = 'off';
      const inp = el('input'); inp.maxLength = 80; inp.placeholder = '哪里没读懂？比如：芸为什么吃斋？';
      inp.setAttribute('enterkeyhint', 'send');
      R.$askBtn = el('button', '', '请教');
      f.append(inp, R.$askBtn);
      f.onsubmit = (e) => {
        e.preventDefault();
        const q = inp.value.trim();
        if (!q || R.asking) return;
        R.asking = true; R.answer = { q, text: '（捋着胡子想了想……）' };
        inp.value = '';
        send({ t: 'book_ask', book: b.id, i: R.i, text: q });
        fillAnswer();
      };
      ask.appendChild(f);
      body.appendChild(ask);
      fillAnswer();
    }

    // 段评
    const cm = el('div', 'rcomments');
    R.$notes = el('div');
    cm.appendChild(R.$notes);
    fillNotes();
    const f2 = el('form', 'rform'); f2.autocomplete = 'off';
    const inp2 = el('input'); inp2.maxLength = 120; inp2.placeholder = '写下你的读后感…'; inp2.setAttribute('enterkeyhint', 'send');
    f2.append(inp2, el('button', '', '留言'));
    f2.onsubmit = (e) => {
      e.preventDefault();
      const t = inp2.value.trim();
      if (!t) return;
      send({ t: 'book_note', book: b.id, i: R.i, text: t });
      inp2.value = '';
      inp2.blur();
    };
    cm.appendChild(f2);
    body.appendChild(cm);

    // 底部再放一个翻页
    if (R.i < n - 1) { const nb = el('button', 'rnext', `下一段：第 ${b.secs[R.i + 1].n} 段 ›`); nb.onclick = () => go(R.i + 1); body.appendChild(nb); }
    card.appendChild(body);
  }

  // 只刷新段评和回答，不重画整页（免得把正在打的字冲掉）
  function fillNotes() {
    const box = R.$notes, b = R.book;
    if (!box) return;
    box.replaceChildren(el('div', 'rlabel', `💬 段评${R.notes ? `（${R.notes.length}）` : ''}`));
    if (!R.notes) return box.appendChild(el('p', 'rhint', '……'));
    if (!R.notes.length) return box.appendChild(el('p', 'rhint', '还没有人在这段留言，来写第一条吧。'));
    for (const nt of R.notes) {
      const row = el('div', 'rnote');
      row.append(el('b', '', nt.name), el('span', 'rtime', ago(nt.at)));
      if (nt.pid === S.me.id) {
        const del = el('button', 'rdel', '删除');
        del.onclick = () => send({ t: 'book_unnote', book: b.id, i: R.i, id: nt.id });
        row.appendChild(del);
      }
      row.appendChild(el('p', '', nt.text));
      box.appendChild(row);
    }
  }
  function fillAnswer() {
    if (!R.$answer) return;
    R.$askBtn.disabled = R.asking;
    const a = R.answer;
    R.$answer.replaceChildren(...(a ? [el('p', 'ranswer' + (a.error ? ' err' : ''), a.q ? `你：${a.q}
白先生：${a.text}` : a.text)] : []));
  }

  // ---------- 服务器消息 ----------
  function onMsg(m) {
    if (!isOpen()) return;
    if (m.t === 'lib') { shelf = m.books; renderShelf(m.reading || {}); }
    else if (m.t === 'book') {
      R.book = m.book; R.counts = m.counts || [];
      go(m.at || 0);
    } else if (m.t === 'book_notes') {
      if (!R.book || m.book !== R.book.id || m.i !== R.i) return;
      R.notes = m.list; R.counts[m.i] = m.count;
      fillNotes();
    } else if (m.t === 'book_ask') {
      if (!R.book || m.book !== R.book.id || m.i !== R.i) return;
      R.asking = false;
      R.answer = { q: R.answer?.q, text: m.text, error: m.error };
      fillAnswer();
    }
  }

  // 键盘：← → 翻页，Esc 合上
  addEventListener('keydown', (e) => {
    if (!isOpen() || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') close();
    else if (R.book && e.key === 'ArrowLeft') go(R.i - 1);
    else if (R.book && e.key === 'ArrowRight') go(R.i + 1);
  });

  return { open, close, isOpen, onMsg, toast };
}
