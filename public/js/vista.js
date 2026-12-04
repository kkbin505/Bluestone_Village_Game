// 观日崖落日远景：坐上观日长椅（或站在栈桥尽头）时切换到的侧视画面。
// 低分辨率像素画 → 放大显示；同样在看海的玩家会并排坐在崖边，头顶显示名字和聊天气泡。
import { seatById, PIER_END, mulberry } from '/shared/map.js';
import { charById } from '/shared/characters.js';
import { charSheet, FW, FH } from './sprites.js';
import { drawBubble, drawLabel } from './render.js';
import { startWaves, stopWaves } from './audio.js';

const CYCLE = 8 * 60 * 1000; // 太阳在“将落未落”之间来回一次的时长

// ---------- 颜色工具 ----------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const stops = (list) => list.map(([t, h]) => [t, hex(h)]);
function grad(st, t) {
  for (let i = 1; i < st.length; i++) {
    if (t <= st[i][0]) return mixc(st[i - 1][1], st[i][1], (t - st[i - 1][0]) / (st[i][0] - st[i - 1][0]));
  }
  return st.at(-1)[1];
}
const SKY_HI = stops([[0, '#2f3f8a'], [0.4, '#7d5ba6'], [0.65, '#e0787c'], [0.85, '#f7a65a'], [1, '#ffd98c']]);
const SKY_LO = stops([[0, '#141943'], [0.4, '#45337a'], [0.65, '#b04b6c'], [0.86, '#ea7442'], [1, '#ffab5a']]);
const C = (h) => hex(h);

export function createVista(canvas, S) {
  const ctx = canvas.getContext('2d');
  const mk = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
  const [low, v] = mk(), [bg, b] = mk(), [fg, f] = mk(), [tmp, tg] = mk();
  tmp.width = FW; tmp.height = FH;
  let ps = 3, LW = 0, LH = 0, dpr = 1, horizon = 0, groundY = 0, sunX = 0, sunR = 8, sunY = 0, s = 0;
  let isOpen = false, openedAt = 0, bgAt = -1e9;
  let muted = localStorage.getItem('waves') === 'off';
  const soundBtn = document.getElementById('vistaSound');
  const setSoundIcon = () => { soundBtn.textContent = muted ? '🔇' : '🔊'; };
  soundBtn.onclick = () => {
    muted = !muted;
    localStorage.setItem('waves', muted ? 'off' : 'on');
    setSoundIcon();
    if (muted) stopWaves(); else startWaves();
  };
  setSoundIcon();

  const P = (g, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const gy = (x) => groundY + Math.round(Math.sin(x * 0.07) * 2 + Math.sin(x * 0.19 + 1) * 1.2);

  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    ps = Math.max(2, Math.round(Math.max(canvas.width, canvas.height) / 340));
    LW = Math.ceil(canvas.width / ps); LH = Math.ceil(canvas.height / ps);
    for (const c of [low, bg, fg]) { c.width = LW; c.height = LH; }
    horizon = Math.round(LH * 0.56);
    groundY = Math.round(LH * 0.8);
    sunX = Math.round(LW * 0.6);
    sunR = Math.max(7, Math.min(18, Math.round(Math.min(LW, LH * 1.6) * 0.055)));
    bgAt = -1e9;
    drawFg();
  }
  addEventListener('resize', () => { if (isOpen) resize(); else LW = 0; });

  // ---------- 背景：天空、云、太阳、远山、海面（每秒重画一次） ----------
  function drawBg(T) {
    // 天空：分带 + 抖动，保持像素味
    const bands = 28;
    for (let y = 0; y < horizon; y++) {
      const t = y / horizon, tb = t * bands, i = Math.floor(tb), fr = tb - i;
      const ca = mixc(grad(SKY_HI, i / bands), grad(SKY_LO, i / bands), s);
      const cb = mixc(grad(SKY_HI, (i + 1) / bands), grad(SKY_LO, (i + 1) / bands), s);
      P(b, 0, y, LW, 1, css(ca));
      if (fr > 0.5) { b.fillStyle = css(cb); for (let x = (y % 2); x < LW; x += 2) b.fillRect(x, y, 1, 1); }
    }
    // 太阳光晕
    sunY = Math.round(horizon - sunR * 1.5 + s * sunR * 2.1);
    b.globalCompositeOperation = 'lighter';
    const glowR = LW * 0.55;
    const g1 = b.createRadialGradient(sunX, sunY, 0, sunX, sunY, glowR);
    g1.addColorStop(0, css(mixc(C('#ffcf7a'), C('#ff7a4a'), s), 0.55));
    g1.addColorStop(0.25, css(mixc(C('#ff9a5a'), C('#d9505a'), s), 0.2));
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g1; b.fillRect(0, 0, LW, horizon);
    b.globalCompositeOperation = 'source-over';
    // 星星（太阳越低越多）
    const starA = Math.max(0, (s - 0.45) / 0.55);
    if (starA > 0) {
      const r = mulberry(42);
      for (let i = 0; i < 60; i++) { const x = Math.floor(r() * LW), y = Math.floor(r() * horizon * 0.4); P(b, x, y, 1, 1, `rgba(255,245,220,${starA * (0.3 + r() * 0.5)})`); }
    }
    // 云：底部被夕阳照亮
    const rc = mulberry(7);
    const lit = mixc(C('#ffc27a'), C('#ff7a6a'), s), mid = mixc(C('#c77a8e'), C('#7a4a78'), s), dark = mixc(C('#8a6aa0'), C('#43356a'), s);
    for (let i = 0; i < 9; i++) {
      const len = 30 + Math.floor(rc() * 60), speed = 0.15 + rc() * 0.35, y0 = Math.floor(horizon * (0.1 + rc() * 0.72));
      const x0 = rc() * 1000;
      const x = Math.floor((x0 + (T / 1000) * speed) % (LW + len * 2)) - len;
      const nearSun = 1 - Math.min(1, Math.abs(x + len / 2 - sunX) / (LW * 0.6));
      const hl = mixc(lit, C('#fff0c8'), nearSun * 0.45);
      const thick = y0 > horizon * 0.5 ? 0.7 : 1;            // 靠近地平线的云更扁
      const puffs = 3 + Math.floor(rc() * 4);
      for (let k = 0; k < puffs; k++) {
        const rx = Math.max(4, Math.floor(len * (0.18 + rc() * 0.2)));
        const ry = Math.max(1, Math.round((2 + rc() * 3) * thick));
        const cx = x + Math.floor(rc() * len), cy = y0 + Math.floor((rc() - 0.5) * 3);
        for (let dy = -ry; dy <= ry; dy++) {
          const w = Math.floor(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
          const col = dy >= ry - 0 ? hl : dy > -ry * 0.2 ? mid : dark;
          P(b, cx - w, cy + dy, w * 2 + 1, 1, css(col, dy === -ry ? 0.55 : 0.92));
        }
      }
    }
    // 太阳（只画地平线以上的部分）
    const sc = mixc(C('#fff2b5'), C('#ff7e48'), s);
    for (let y = -sunR; y <= sunR; y++) {
      const yy = sunY + y;
      if (yy >= horizon) break;
      const w = Math.floor(Math.sqrt(sunR * sunR - y * y));
      P(b, sunX - w, yy, w * 2 + 1, 1, css(sc));
    }
    // 远处的海岬（左）与小岛（右）
    const hill = mixc(C('#6a4a72'), C('#2e2244'), s), hill2 = mixc(C('#8a5a78'), C('#4a3156'), s);
    for (let x = 0; x < LW * 0.4; x++) {
      const k = x / (LW * 0.4);
      const h = Math.max(0, Math.round((Math.sin(k * 3.2 + 0.3) * 0.6 + 0.5) * LH * 0.06 * (1 - k * 0.9) + Math.sin(x * 0.3) * 0.6));
      P(b, x, horizon - h, 1, h, css(hill));
      const h2 = Math.max(0, Math.round(h * 0.45));
      P(b, x, horizon - h2, 1, h2, css(hill2));
    }
    for (let x = Math.floor(LW * 0.83); x < LW * 0.9; x++) P(b, x, horizon - 2 - (x % 3 === 0 ? 1 : 0), 1, 3, css(hill));
    // 海面
    const seaTop = mixc(C('#e7a07e'), C('#b45c78'), s), seaDeep = mixc(C('#3b3f78'), C('#1e2047'), s);
    for (let y = horizon; y < LH; y++) {
      const t = Math.min(1, (y - horizon) / (groundY - horizon));
      P(b, 0, y, LW, 1, css(mixc(seaTop, seaDeep, Math.pow(t, 0.6))));
    }
    const rw = mulberry(99);
    for (let i = 0; i < LW * 0.6; i++) {
      const y = horizon + 2 + Math.floor(rw() * (groundY - horizon));
      P(b, Math.floor(rw() * LW), y, 2 + Math.floor(rw() * 6), 1, css(seaDeep, 0.35));
    }
    P(b, 0, horizon, LW, 1, css(mixc(C('#ffd29a'), C('#ff9a6a'), s), 0.7)); // 海平线的亮线
  }

  // ---------- 前景：崖顶、灌木、松树、木栏（尺寸变化时重画） ----------
  function drawFg() {
    f.clearRect(0, 0, LW, LH);
    const dark = '#1b1522', rim = '#b8603e';
    for (let x = 0; x < LW; x++) { const y = gy(x); P(f, x, y, 1, LH - y, dark); P(f, x, y, 1, 1, rim); }
    const r = mulberry(5);
    for (let i = 0; i < LW / 12; i++) {
      const cx = Math.floor(r() * LW), rad = 2 + Math.floor(r() * 4), base = gy(cx);
      for (let y = -rad; y <= 0; y++) { const w = Math.floor(Math.sqrt(rad * rad - y * y)); P(f, cx - w, base + y, w * 2 + 1, 1, dark); }
      P(f, cx - Math.floor(rad / 2), base - rad, rad, 1, '#7a3e3a');
    }
    // 木栏
    const y0 = groundY - 6;
    P(f, Math.floor(LW * 0.16), y0, Math.floor(LW * 0.68), 1, '#2a1f2a');
    for (let x = Math.floor(LW * 0.16); x < LW * 0.84; x += 12) P(f, x, y0, 1, gy(x) - y0, '#2a1f2a');
    // 松树剪影
    const pine = (cx, h) => {
      const base = gy(cx) + 2;
      P(f, cx - 1, base - h * 0.25, 3, h * 0.25, '#120e18');
      for (let layer = 0; layer < 5; layer++) {
        const ly = base - h * 0.2 - layer * h * 0.16, lw = h * 0.42 * (1 - layer * 0.17);
        for (let i = 0; i < h * 0.2; i++) {
          const w = Math.round(lw * (i / (h * 0.2)));
          P(f, Math.round(cx - w / 2), Math.round(ly - h * 0.2 + i), w, 1, '#141019');
          if (cx < sunX) P(f, Math.round(cx + w / 2), Math.round(ly - h * 0.2 + i), 1, 1, '#6a3436');
        }
      }
    };
    pine(Math.round(LW * 0.05), Math.round(LH * 0.5));
    pine(Math.round(LW * 0.14), Math.round(LH * 0.3));
    pine(Math.round(LW * 0.95), Math.round(LH * 0.46));
    pine(Math.round(LW * 0.86), Math.round(LH * 0.26));
  }

  // 正在看海的人：坐在观日长椅上，或站在栈桥尽头
  function watchers() {
    const all = [S.me, ...S.others.values()];
    return all.filter((p) => (p.seat && seatById[p.seat]?.view) || (!p.seat && Math.hypot(p.x - PIER_END.x, p.y - PIER_END.y) < 30))
      .sort((a, b) => a.x - b.x);
  }

  function drawPerson(p, x) {
    const look = charById[p.charId]?.look;
    if (!look) return;
    const sit = !!p.seat;
    tg.clearRect(0, 0, FW, FH);
    tg.globalCompositeOperation = 'source-over';
    tg.drawImage(charSheet(look), (sit ? 3 : 0) * FW, (sit ? 4 : 3) * FH, FW, FH, 0, 0, FW, FH);
    tg.globalCompositeOperation = 'source-atop';
    tg.fillStyle = 'rgba(40,22,40,0.5)'; tg.fillRect(0, 0, FW, FH);           // 逆光
    tg.fillStyle = 'rgba(255,150,80,0.35)'; tg.fillRect(0, 0, FW, 2);          // 头顶的一线暖光
    tg.globalCompositeOperation = 'source-over';
    const dy = gy(x) - FH + (sit ? 4 : 1);
    v.drawImage(tmp, x - FW / 2, dy);
    return dy;
  }

  function draw(now) {
    if (!LW) resize();
    const T = Date.now() + S.timeOffset;
    s = 0.5 - 0.5 * Math.cos((2 * Math.PI * T) / CYCLE);
    if (now - bgAt > 1000) { drawBg(T); bgAt = now; }
    v.drawImage(bg, 0, 0);

    // 星星闪烁
    if (s > 0.5) {
      const r = mulberry(3);
      for (let i = 0; i < 14; i++) {
        const x = Math.floor(r() * LW), y = Math.floor(r() * horizon * 0.45), ph = r() * 6;
        const a = (s - 0.5) * 2 * (0.5 + 0.5 * Math.sin(now / 500 + ph));
        P(v, x, y, 1, 1, `rgba(255,250,230,${a})`);
      }
    }
    // 远处渔村灯火 + 倒影
    const rl = mulberry(11);
    for (let i = 0; i < 16; i++) {
      const x = Math.floor(LW * (0.03 + rl() * 0.32)), y = horizon - 1 - Math.floor(rl() * 3), ph = rl() * 6;
      const a = 0.55 + 0.45 * Math.sin(now / 300 + ph * 3);
      P(v, x, y, 1, 1, `rgba(255,214,130,${a})`);
      if (i % 2) P(v, x, horizon + 2 + (i % 3), 1, 2, `rgba(255,200,120,${a * 0.35})`);
    }
    // 夕阳倒影：一条闪动的金色光路
    const bucket = Math.floor(now / 140);
    const span = groundY - horizon;
    for (let y = horizon + 1; y < groundY + 4; y += 1) {
      if ((y + bucket) % 2) continue;
      const k = (y - horizon) / span;
      const half = sunR * (1 - s * 0.4) + k * LW * 0.13;
      const r = mulberry(bucket * 131 + y * 7);
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        if (r() > 0.75) continue;
        const x = Math.round(sunX + (r() - 0.5) * 2 * half * (0.3 + r() * 0.7));
        const w = 2 + Math.floor(r() * (5 - k * 2));
        const col = ['#fff0b8', '#ffc670', '#ff9a5c'][Math.floor(r() * 3)];
        v.globalAlpha = (1 - k * 0.55) * (1 - s * 0.35);
        P(v, x, y, w, 1, col);
      }
    }
    v.globalAlpha = 1;
    // 海面零星碎光
    const rs = mulberry(Math.floor(now / 400));
    for (let i = 0; i < 10; i++) P(v, Math.floor(rs() * LW), horizon + 3 + Math.floor(rs() * span), 2, 1, 'rgba(255,210,160,0.35)');
    // 远方的船
    const bx = Math.floor(((T / 1000) * 1.2) % (LW + 60)) - 30, by = horizon + Math.round(span * 0.2);
    P(v, bx, by, 11, 2, '#251c30'); P(v, bx + 2, by - 2, 5, 2, '#251c30'); P(v, bx + 5, by - 6, 1, 4, '#251c30');
    P(v, bx + 3, by - 1, 1, 1, '#ffe08a'); P(v, bx + 6, by - 1, 1, 1, '#ffe08a');
    P(v, bx + 3, by + 3, 1, 2, 'rgba(255,224,138,0.3)');
    // 海鸥
    for (let i = 0; i < 3; i++) {
      const x = Math.floor(((T / 1000) * (3 + i) + i * LW / 3) % (LW + 20)) - 10;
      const y = Math.floor(horizon * (0.3 + i * 0.09) + Math.sin(T / 1500 + i) * 4);
      const up = Math.floor(now / 260 + i) % 2;
      for (const [dx, dy] of [[-3, up ? -1 : 1], [-2, 0], [-1, 0], [0, 1], [1, 0], [2, 0], [3, up ? -1 : 1]]) P(v, x + dx, y + dy, 1, 1, '#2a2035');
    }

    v.drawImage(fg, 0, 0);

    // 看海的人
    const ws = watchers();
    const n = ws.length, gap = Math.min(LW * 0.14, (LW * 0.62) / Math.max(1, n));
    const heads = [];
    ws.forEach((p, i) => {
      const x = Math.round(LW / 2 + (i - (n - 1) / 2) * gap);
      const dy = drawPerson(p, x);
      if (dy != null) heads.push({ p, x, y: dy });
    });

    // 放大到屏幕
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, LW * ps, LH * ps);

    for (const h of heads) {
      const sx = h.x * ps, sy = (h.y - 1) * ps;
      drawLabel(ctx, dpr, sx, sy, h.p.name, h.p === S.me ? '#a8f0a0' : '#ffffff');
      let top = sy - 12 * dpr;
      const bub = S.bubbles.get(h.p.id);
      if (bub && bub.until > now) top = drawBubble(ctx, dpr, sx, top + 4 * dpr, bub.text, Math.min(1, (bub.until - now) / 400));
      const em = S.emoteFx.get(h.p.id);
      if (em && em.until > now) {
        ctx.font = `${Math.round(22 * dpr)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(em.e, sx, top);
      }
    }

    // 标题与诗句，进来时淡入淡出
    const e = (now - openedAt) / 1000;
    const a = e < 1.2 ? e / 1.2 : e < 5 ? 1 : Math.max(0, 1 - (e - 5) / 1.5);
    if (a > 0) {
      ctx.globalAlpha = a;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(80,20,40,0.6)'; ctx.shadowBlur = 8 * dpr;
      ctx.fillStyle = '#fff3dc';
      ctx.font = `bold ${Math.round(30 * dpr)}px serif`;
      ctx.fillText('观 日 崖', canvas.width / 2, canvas.height * 0.13);
      ctx.font = `${Math.round(15 * dpr)}px serif`;
      ctx.fillText('落霞与孤鹜齐飞，秋水共长天一色', canvas.width / 2, canvas.height * 0.13 + 34 * dpr);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  return {
    draw,
    isOpen: () => isOpen,
    open() {
      if (isOpen) return;
      isOpen = true;
      openedAt = performance.now();
      resize();
      canvas.classList.remove('hidden');
      soundBtn.classList.remove('hidden');
      document.body.classList.add('vista');
      if (!muted) startWaves();
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      canvas.classList.add('hidden');
      soundBtn.classList.add('hidden');
      document.body.classList.remove('vista');
      stopWaves();
    },
  };
}
