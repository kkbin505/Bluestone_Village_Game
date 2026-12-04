// 渲染：地面 → 按 y 排序的物件与角色 → 夜色与灯光 → 名字、气泡（屏幕空间）
import { TILE, W, H, map, fishById } from '/shared/map.js';
import { charById } from '/shared/characters.js';
import { buildGround, objectSprite, charSheet, catSprite, dogSprite, DOG_W, DOG_H, FW, FH, bedSprite, cropSprite, herbSprite } from './sprites.js';
import { stage, dayKey } from '/shared/farm.js';

function wrap(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

// 聊天气泡；返回气泡顶部 y
export function drawBubble(ctx, dpr, sx, sy, text, alpha) {
  const fs = Math.round(12 * dpr);
  ctx.font = `${fs}px sans-serif`;
  const lines = wrap(ctx, text, 150 * dpr);
  const lh = fs * 1.3, pad = 6 * dpr;
  const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2;
  const bh = lines.length * lh + pad * 1.4;
  const bx = sx - bw / 2, by = sy - bh - 6 * dpr;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(255,250,240,0.95)';
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = dpr;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 6 * dpr);
  ctx.moveTo(sx - 5 * dpr, by + bh); ctx.lineTo(sx, by + bh + 6 * dpr); ctx.lineTo(sx + 5 * dpr, by + bh);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2b2118';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, sx, by + pad * 0.8 + i * lh));
  ctx.globalAlpha = 1;
  return by;
}

export function drawLabel(ctx, dpr, sx, sy, text, color) {
  ctx.font = `bold ${Math.round(11 * dpr)}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.strokeText(text, sx, sy);
  ctx.fillStyle = color;
  ctx.fillText(text, sx, sy);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const ground = buildGround();
  const cats = [catSprite(0), catSprite(1)];
  // 柯基：朝左 4 帧 + 镜像出朝右 4 帧
  const dogL = [0, 1, 2, 3].map(dogSprite);
  const dogR = dogL.map((src) => {
    const c = document.createElement('canvas'); c.width = DOG_W; c.height = DOG_H;
    const g = c.getContext('2d'); g.translate(DOG_W, 0); g.scale(-1, 1); g.drawImage(src, 0, 0);
    return c;
  });
  const light = document.createElement('canvas');
  const lctx = light.getContext('2d');
  let scale = 3, dpr = 1, cam = { x: 0, y: 0 }, vw = 0, vh = 0;

  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    light.width = canvas.width; light.height = canvas.height;
    scale = Math.max(2, Math.round(Math.min(canvas.width, canvas.height * 1.3) / (TILE * 13)));
    vw = canvas.width / scale; vh = canvas.height / scale;
  }
  addEventListener('resize', resize);
  resize();

  const toScreen = (x, y) => [(x - cam.x) * scale, (y - cam.y) * scale];
  const toWorld = (sx, sy) => [sx * dpr / scale + cam.x, sy * dpr / scale + cam.y];

  // step 是已经走过的像素数：脚步跟着实际走的距离换帧，走得慢脚步也慢，不会“滑冰”
  const STRIDE = 5.5;
  function drawChar(look, x, y, dir, moving, seat, step = 0) {
    const sheet = charSheet(look);
    let col = 0, row = dir;
    if (seat) { row = 4; col = dir; }
    else if (moving) col = [1, 2, 3, 2][Math.floor(step / STRIDE) % 4];
    const sx = Math.round(x) - FW / 2, sy = Math.round(y) - FH + 1 + (seat ? 2 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(Math.round(x) - 5, Math.round(y) - 1, 10, 2);
    ctx.fillRect(Math.round(x) - 4, Math.round(y) - 2, 8, 4);
    ctx.drawImage(sheet, col * FW, row * FH, FW, FH, sx, sy, FW, FH);
  }

  function nightAlpha(date) {
    // 以北京时间计算昼夜
    const h = ((date.getUTCHours() + 8) % 24) + date.getUTCMinutes() / 60;
    if (h >= 6.5 && h < 17.5) return 0;
    if (h >= 17.5 && h < 19.5) return ((h - 17.5) / 2) * 0.55;
    if (h >= 5 && h < 6.5) return (1 - (h - 5) / 1.5) * 0.55;
    return 0.55;
  }

  const bubble = (sx, sy, text, alpha) => drawBubble(ctx, dpr, sx, sy, text, alpha);
  const label = (sx, sy, text, color) => drawLabel(ctx, dpr, sx, sy, text, color);

  // —— 菜园 ——
  const PIPE = '#9fbf5a', PIPE_HI = '#c3dc7a', PIPE_JOINT = '#6f8f3a';
  const bedRows = [...new Set(map.farm.map((p) => p.ty))];
  const farmX0 = Math.min(...map.farm.map((p) => p.tx)) * TILE, farmX1 = (Math.max(...map.farm.map((p) => p.tx)) + 2) * TILE;
  function drawFarmGround(F, serverNow) {
    const today = dayKey(serverNow);
    for (const spot of map.farm) {
      const pl = F.plots[spot.id];
      ctx.drawImage(bedSprite(pl?.wet === today || F.autoDay === today), spot.tx * TILE, spot.ty * TILE);
    }
    // 竹管：每排菜畦上沿一根横管，东头一根竖管接到水桶
    for (const ty of bedRows) {
      const y = ty * TILE;
      ctx.fillStyle = PIPE; ctx.fillRect(farmX0, y, farmX1 - farmX0, 2);
      ctx.fillStyle = PIPE_HI; ctx.fillRect(farmX0, y, farmX1 - farmX0, 1);
      ctx.fillStyle = PIPE_JOINT;
      for (let x = farmX0; x < farmX1; x += 8) ctx.fillRect(x, y, 1, 2);
    }
    const vx = farmX1 - 4, vy0 = bedRows[0] * TILE, vy1 = bedRows.at(-1) * TILE + 2;
    ctx.fillStyle = PIPE; ctx.fillRect(vx, vy0, 2, vy1 - vy0);
    ctx.fillStyle = PIPE_HI; ctx.fillRect(vx, vy0, 1, vy1 - vy0);
  }
  // 浇水：5 点自动浇水时每根竹管往下滴水 40 秒；有人亲手浇水时那一格溅起水花
  function drawFarmWater(F, serverNow, t, fx) {
    const auto = serverNow - (F.autoAt || 0);
    if (auto >= 0 && auto < 40000) {
      const fade = Math.min(1, (40000 - auto) / 3000);
      ctx.fillStyle = `rgba(120,190,240,${0.85 * fade})`;
      for (const spot of map.farm) for (const nx of [3, 8, 13]) {
        const ox = spot.tx * TILE + nx, oy = spot.ty * TILE + 2;
        for (let k = 0; k < 2; k++) {
          const ph = ((t / 55 + nx * 3 + spot.tx * 5 + k * 6) % 12);
          ctx.fillRect(ox, oy + ph, 1, 2);
        }
      }
    }
    if (!fx) return;
    for (const [id, f] of fx) {
      const spot = map.farm.find((p) => p.id === id);
      const k = (t - f.start) / 1400;
      if (!spot || k > 1) { fx.delete(id); continue; }
      ctx.fillStyle = `rgba(140,200,245,${1 - k * 0.6})`;
      for (let i = 0; i < 7; i++) {
        const x = spot.tx * TILE + 2 + ((i * 5 + 3) % 12);
        const y = spot.ty * TILE - 8 + ((t / 40 + i * 7) % 18);
        ctx.fillRect(x, y, 1, 2);
      }
    }
  }

  function draw(S, now) {
    const t = now;
    const me = S.me;
    // 相机
    const mw = W * TILE, mh = H * TILE;
    cam.x = vw >= mw ? (mw - vw) / 2 : Math.max(0, Math.min(mw - vw, me.x - vw / 2));
    cam.y = vh >= mh ? (mh - vh) / 2 : Math.max(0, Math.min(mh - vh, me.y - 12 - vh / 2));
    cam.x = Math.round(cam.x * scale) / scale; cam.y = Math.round(cam.y * scale) / scale;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#2d4a24';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, -cam.x * scale, -cam.y * scale);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ground[Math.floor(t / 600) % 2], 0, 0);
    const serverNow = Date.now() + S.timeOffset;
    const F = S.farm;
    if (F) drawFarmGround(F, serverNow);
    // 指路：地上一串往前流动的金色光点
    if (S.nav) S.nav.path.forEach(([px, py], i) => {
      const k = (i - t / 160) % 4, a = 0.35 + 0.65 * (((k % 4) + 4) % 4 < 1 ? 1 : 0.25);
      ctx.fillStyle = `rgba(255,214,90,${a})`;
      ctx.fillRect(px - 1, py - 2, 2, 4); ctx.fillRect(px - 2, py - 1, 4, 2);
    });

    // 收集可见对象
    const x0 = cam.x - 64, x1 = cam.x + vw + 64, y0 = cam.y - 16, y1 = cam.y + vh + 100;
    const list = [];
    for (const o of map.objects) {
      const bx = o.tx * TILE, by = (o.ty + o.th) * TILE;
      if (bx + o.tw * TILE < x0 || bx > x1 || by < y0 || by - 100 > y1) continue;
      list.push({ y: by, o });
    }
    const people = [];
    for (const n of S.npcs) people.push({ y: n.y + (n.seat ? 4 : 0), n });
    for (const p of S.others.values()) people.push({ y: p.y + (p.seat ? 4 : 0), p });
    people.push({ y: me.y + (me.seat ? 4 : 0), p: me });
    for (const e of people) list.push(e);
    if (F) for (const spot of map.farm) {
      const pl = F.plots[spot.id];
      if (pl) list.push({ y: (spot.ty + 1) * TILE - 0.5, plant: cropSprite(pl.crop, stage(pl, serverNow, F.grow)), spot });
    }
    for (const [id, h] of Object.entries(S.herbs || {})) list.push({ y: h.ty * TILE + 13, herb: h, id });
    list.sort((a, b) => a.y - b.y);

    for (const e of list) {
      if (e.plant) ctx.drawImage(e.plant, e.spot.tx * TILE, (e.spot.ty + 1) * TILE - 20);
      else if (e.herb) {
        const h = e.herb, hx = h.tx * TILE + 2, hy = h.ty * TILE + 3;
        ctx.drawImage(herbSprite(h.kind), hx, hy);
        // 一闪一闪的小光点，远远就能看见
        const k = ((t / 90 + h.tx * 7 + h.ty * 3) % 24);
        if (k < 8) { ctx.fillStyle = `rgba(255,250,200,${1 - k / 8})`; ctx.fillRect(hx + 9, hy - 2, 1, 3); ctx.fillRect(hx + 8, hy - 1, 3, 1); }
      }
      else if (e.o) {
        const img = objectSprite(e.o);
        const dx = e.o.tx * TILE + Math.floor((e.o.tw * TILE - img.width) / 2);
        const dy = (e.o.ty + e.o.th) * TILE - img.height;
        ctx.drawImage(img, dx, dy);
      } else if (e.n) {
        const n = e.n;
        if (n.npc.kind === 'dog') {
          const f = n.moving ? (Math.floor(t / 90) % 2 ? 1 : 2) : n.sit ? 3 : 0;
          const since = t - (S.dogBarkAt || -1e9);
          const hop = since < 600 && since % 280 < 120 ? 2 : 0;   // 叫一声跳一下，共两下
          ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(Math.round(n.x) - 8, Math.round(n.y) - 1, 16, 2);
          ctx.drawImage((n.dir === 2 ? dogR : dogL)[f], Math.round(n.x) - DOG_W / 2, Math.round(n.y) - DOG_H + 1 - hop);
        } else if (n.npc.kind === 'cat') {
          ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(Math.round(n.x) - 6, Math.round(n.y) - 1, 12, 2);
          ctx.drawImage(cats[Math.floor(t / 700) % 2], Math.round(n.x) - 7, Math.round(n.y) - 10);
        } else drawChar(n.npc.look, n.x, n.y, n.dir, n.moving, null, (serverNow / 1000) * (n.npc.speed || 20));
      } else {
        const p = e.p;
        const look = charById[p.charId]?.look;
        if (look) drawChar(look, p.x, p.y, p.dir, p.walking, p.seat, p.step || 0);
      }
    }

    if (F) drawFarmWater(F, serverNow, t, S.farmFx);

    // 钓鱼：鱼竿、鱼线和浮漂（自己和别人）
    const anglers = [];
    if (S.fishing) anglers.push([me, S.fishing.spot, S.fishing.bite]);
    for (const [id, sid] of S.fishers || []) { const p = S.others.get(id); if (p && fishById[sid]) anglers.push([p, fishById[sid], 0]); }
    for (const [p, spot, bite] of anglers) {
      const [dx, dy] = [[0, 1], [-1, 0], [1, 0], [0, -1]][spot.dir];
      const hx = p.x + dx * 4, hy = p.y - 10;
      const tipX = p.x + dx * 13, tipY = p.y - 20 + dy * 4;
      const biting = bite && t - bite < 1600;
      const bobY = spot.by + (biting ? 2 + Math.sin(t / 40) : Math.sin(t / 380 + p.x) * 0.8);
      ctx.strokeStyle = '#4a2f1a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tipX, tipY); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,240,.7)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.quadraticCurveTo((tipX + spot.bx) / 2, Math.max(tipY, bobY) + 6, spot.bx, bobY - 1); ctx.stroke();
      ctx.fillStyle = '#d8382a'; ctx.fillRect(spot.bx - 1, bobY - 3, 3, 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(spot.bx - 1, bobY - 1, 3, 1);
      if (biting) { // 水花一圈圈散开
        const r = ((t - bite) % 500) / 500 * 7 + 2;
        ctx.strokeStyle = `rgba(255,255,255,${0.8 - r / 12})`; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.ellipse(spot.bx + 0.5, spot.by, r, r * 0.45, 0, 0, 7); ctx.stroke();
      }
    }

    // 越靠近海边，画面越染上金色的黄昏光
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const coast = Math.max(0, Math.min(1, (me.y / TILE - 44) / 7));
    if (coast > 0) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = `rgba(255,140,60,${0.2 * coast})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      const gr = ctx.createLinearGradient(0, canvas.height, 0, 0);
      gr.addColorStop(0, `rgba(255,170,90,${0.22 * coast})`); gr.addColorStop(1, 'rgba(160,90,140,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // 夜色
    // 传说海仙守着海边的黄昏，所以海边的夜色淡一些
    const na = (S.forceNight ?? nightAlpha(new Date(Date.now() + S.timeOffset))) * (1 - 0.6 * coast);
    if (na > 0.01) {
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, light.width, light.height);
      lctx.fillStyle = `rgba(12,18,48,${na})`;
      lctx.fillRect(0, 0, light.width, light.height);
      lctx.globalCompositeOperation = 'destination-out';
      const glow = (wx, wy, r) => {
        const [sx, sy] = toScreen(wx, wy);
        const rr = r * scale;
        if (sx < -rr || sy < -rr || sx > light.width + rr || sy > light.height + rr) return;
        const gr = lctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = gr; lctx.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
      };
      for (const l of map.lights) glow(l.x, l.y, l.r);
      glow(me.x, me.y - 10, 40);
      ctx.drawImage(light, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (const l of map.lights) {
        const [sx, sy] = toScreen(l.x, l.y);
        const rr = l.r * 0.6 * scale;
        if (sx < -rr || sy < -rr || sx > canvas.width + rr || sy > canvas.height + rr) continue;
        const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        gr.addColorStop(0, `rgba(255,150,60,${0.35 * na})`); gr.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = gr; ctx.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // 名字、气泡、表情
    const heads = [];
    for (const n of S.npcs) if (n.npc.kind !== 'cat') heads.push({ x: n.x, y: n.y + (n.npc.kind === 'dog' ? 9 : 0), name: n.npc.name, color: '#ffe08a', id: 'npc:' + n.npc.id });
    for (const p of S.others.values()) heads.push({ x: p.x, y: p.y + (p.seat ? 2 : 0), name: p.name, color: '#ffffff', id: p.id, status: p.status });
    heads.push({ x: me.x, y: me.y + (me.seat ? 2 : 0), name: me.name, color: '#a8f0a0', id: me.id, status: me.status });
    for (const h of heads) {
      const [sx, sy] = toScreen(h.x, h.y - 24);
      if (sx < -200 || sy < -200 || sx > canvas.width + 200 || sy > canvas.height + 200) continue;
      label(sx, sy, h.name, h.color);
      let top = sy - 12 * dpr;
      if (h.status === 'game') {
        ctx.font = `${Math.round(14 * dpr)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText('🎮', sx, top + 2 * dpr);
        top -= 16 * dpr;
      }
      const b = h.id && S.bubbles.get(h.id);
      if (b && b.until > now) top = bubble(sx, top + 4 * dpr, b.text, Math.min(1, (b.until - now) / 400));
      const em = h.id && S.emoteFx.get(h.id);
      if (em && em.until > now) {
        const k = (now - em.start) / 300;
        const bounce = k < 1 ? Math.sin(k * Math.PI) * 8 * dpr : 0;
        ctx.font = `${Math.round(22 * dpr)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.globalAlpha = Math.min(1, (em.until - now) / 300);
        ctx.fillText(em.e, sx, top - bounce);
        ctx.globalAlpha = 1;
      }
    }
    // 指路：玩家身边的箭头 + 目的地上方的标记
    if (S.nav) {
      const nv = S.nav, aim = nv.path[Math.min(2, nv.path.length - 1)] || [nv.x, nv.y];
      const ang = Math.atan2(aim[1] - (me.y - 4), aim[0] - me.x);
      const [cx, cy] = toScreen(me.x + Math.cos(ang) * 20, me.y - 6 + Math.sin(ang) * 20);
      const r = 7 * dpr + Math.sin(now / 180) * dpr;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
      ctx.fillStyle = '#ffd65a'; ctx.strokeStyle = 'rgba(60,40,10,.8)'; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.7, -r * 0.75); ctx.lineTo(-r * 0.3, 0); ctx.lineTo(-r * 0.7, r * 0.75); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
      const [dx, dy] = toScreen(nv.x, nv.y - 30);
      if (dx > 0 && dy > 0 && dx < canvas.width && dy < canvas.height) {
        const bob = Math.sin(now / 200) * 3 * dpr;
        ctx.font = `${Math.round(20 * dpr)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText('📍', dx, dy + bob);
      }
    }
    // 交互提示标记
    if (S.target) {
      const [sx, sy] = toScreen(S.target.x, S.target.y - ({ seat: 14, plot: 6 }[S.target.kind] ?? 30));
      const bob = Math.sin(now / 200) * 2 * dpr;
      ctx.fillStyle = '#ffe08a';
      ctx.beginPath();
      ctx.moveTo(sx - 5 * dpr, sy - 12 * dpr + bob); ctx.lineTo(sx + 5 * dpr, sy - 12 * dpr + bob); ctx.lineTo(sx, sy - 5 * dpr + bob);
      ctx.fill();
    }
  }

  return { draw, toWorld, groundCanvas: ground[0], get scale() { return scale; } };
}
