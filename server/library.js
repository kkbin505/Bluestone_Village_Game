// 白先生的书架：books/*.txt 里的书、每段的读者留言（段评）、读到哪儿、请教白先生
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { data, save } from './db.js';
import { npcById } from '../shared/npcs.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'books');
const NOTE_MAX = 120;      // 一条留言最多字数
const NOTES_PER_SEC = 200; // 每段最多留几条，多了删最早的
const NOTE_GAP = 8000;     // 同一人两条留言至少间隔（毫秒）

// 解析书文件，格式见 books/fusheng-1.txt 开头的说明
export function parseBook(id, txt) {
  const book = { id, title: id, author: '', intro: '', guide: '', people: [], end: '', secs: [] };
  const KEYS = { 书名: 'title', 作者: 'author', 简介: 'intro', 说明: 'guide', 结语: 'end' };
  let sec = null, part = null;
  for (const raw of txt.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('==')) {
      sec = { n: line.slice(2).trim(), orig: [], plain: [], notes: [] };
      book.secs.push(sec);
      part = null;
      continue;
    }
    if (!sec) {
      const m = line.match(/^(\S+?)：(.*)$/);
      if (m?.[1] === '人物') book.people.push(m[2].trim());
      else if (m && KEYS[m[1]]) book[KEYS[m[1]]] = m[2].trim();
      continue;
    }
    if (line === '原文') part = 'orig';
    else if (line === '白话') part = 'plain';
    else if (line.startsWith('注：')) sec.notes.push(line.slice(2).trim());
    else if (part) sec[part].push(line);
  }
  return book;
}

function loadBooks() {
  const books = new Map();
  if (!fs.existsSync(DIR)) return books;
  for (const f of fs.readdirSync(DIR).sort()) {
    if (!f.endsWith('.txt')) continue;
    const id = f.slice(0, -4);
    if (!/^[\w-]{1,40}$/.test(id)) continue;
    const b = parseBook(id, fs.readFileSync(path.join(DIR, f), 'utf8'));
    if (b.secs.length) books.set(id, b);
  }
  console.log(`[library] 书架上有 ${books.size} 本书：${[...books.values()].map((b) => b.title).join('、') || '（空）'}`);
  return books;
}

export function createLibrary({ ai, clean, getConns }) {
  const books = loadBooks();
  data.bookNotes ||= {}; // bookId -> { 段序号: [{ id, pid, name, text, at }] }
  // 白先生讲书；他还没有闲聊人设时，用这段简短的身份
  const teacher = { ...npcById.teacher, persona: npcById.teacher.persona || '你是青石村私塾的白先生，年近六十，学问好，讲书耐心，说话文雅，偶尔引一句古语。' };

  const notesOf = (bid, i) => data.bookNotes[bid]?.[i] || [];
  const counts = (bid) => books.get(bid).secs.map((_, i) => notesOf(bid, i).length);
  const shelf = () => [...books.values()].map((b) => ({ id: b.id, title: b.title, author: b.author, intro: b.intro, secs: b.secs.length }));
  const pick = (m) => {
    const b = books.get(m.book);
    const i = Math.floor(+m.i);
    return b && i >= 0 && i < b.secs.length ? [b, i] : [];
  };
  const notesMsg = (bid, i) => ({ t: 'book_notes', book: bid, i, list: notesOf(bid, i), count: notesOf(bid, i).length });
  // 留言变了：发给所有正在看这一段的人
  function pushNotes(bid, i) {
    const msg = notesMsg(bid, i);
    for (const c of getConns()) if (c.reading?.book === bid && c.reading.i === i) c.send(msg);
  }

  async function handle(c, m) {
    switch (m.t) {
      case 'lib':
        return c.send({ t: 'lib', books: shelf(), reading: c.p.reading || {} });
      case 'book_open': {
        const b = books.get(m.book);
        if (!b) return;
        return c.send({ t: 'book', book: b, at: c.p.reading?.[b.id] || 0, counts: counts(b.id) });
      }
      case 'book_page': { // 翻到某段：记下进度，并发这一段的留言
        const [b, i] = pick(m);
        if (!b) return;
        c.reading = { book: b.id, i };
        if ((c.p.reading ||= {})[b.id] !== i) { c.p.reading[b.id] = i; save(); }
        return c.send(notesMsg(b.id, i));
      }
      case 'book_close':
        c.reading = null;
        return;
      case 'book_note': {
        const [b, i] = pick(m);
        const text = clean(m.text, NOTE_MAX);
        if (!b || !text) return;
        const now = Date.now();
        if (now - (c.lastNote || 0) < NOTE_GAP) return c.send({ t: 'sys', text: '写得太快啦，歇口气再写' });
        c.lastNote = now;
        const list = ((data.bookNotes[b.id] ||= {})[i] ||= []);
        list.push({ id: Math.random().toString(36).slice(2, 10), pid: c.p.id, name: c.p.name, text, at: now });
        if (list.length > NOTES_PER_SEC) list.splice(0, list.length - NOTES_PER_SEC);
        save();
        return pushNotes(b.id, i);
      }
      case 'book_unnote': { // 只能删自己的留言
        const [b, i] = pick(m);
        if (!b) return;
        const list = notesOf(b.id, i);
        const k = list.findIndex((n) => n.id === m.id && n.pid === c.p.id);
        if (k < 0) return;
        list.splice(k, 1);
        save();
        return pushNotes(b.id, i);
      }
      case 'book_ask': { // 请教白先生：把这一段的原文、白话和批注交给 AI
        const [b, i] = pick(m);
        const text = clean(m.text, 80);
        if (!b || !text) return;
        const s = b.secs[i];
        const reply = (t, error) => c.send({ t: 'book_ask', book: b.id, i, text: t, error });
        if (!ai.enabled) return reply('（白先生正在午睡，改日再来请教吧）', true);
        const context = [
          `对方正在读你借给他的《${b.title}》（${b.author}）第${s.n}段。`,
          `原文：${s.orig.join('')}`,
          `白话：${s.plain.join('')}`,
          s.notes.length ? `你写的批注：${s.notes.join(' ')}` : '',
          '请以私塾先生的身份，结合这一段给他讲解：字词、典故、人物心思、写法妙处都可以讲。说清楚为主；书里没写的史实不要编造，拿不准就说“老夫也不敢断言”。涉及男女情事的地方，点到为止、含蓄文雅。',
        ].filter(Boolean).join('\n');
        try {
          reply(await ai.chat(c.p, teacher, text, { context, key: `book:${b.id}:${i}`, limit: 120 }));
        } catch (e) {
          reply(`（${e.message}）`, true);
        }
        return;
      }
    }
  }

  return { handle, count: () => books.size };
}
