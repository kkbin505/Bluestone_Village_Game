// 右上角常驻小地图：整个村子缩小显示，🔴 是自己，白点是其他村民，金圈是正在指路的目的地。点它打开大地图。
import { TILE, W, H } from '/shared/map.js';
import { drawMapBase } from './guide.js';

const SC = 3; // 每格 3 像素，画布 180×186，CSS 再缩小显示

export function createMinimap({ S, groundCanvas, onOpen }) {
  const cv = document.getElementById('minimap');
  cv.width = W * SC; cv.height = H * SC;
  const g = cv.getContext('2d');
  const k = SC / TILE;

  // 底图只画一次
  const base = document.createElement('canvas');
  base.width = cv.width; base.height = cv.height;
  drawMapBase(base.getContext('2d'), groundCanvas, SC);

  cv.onclick = onOpen;

  const dot = (x, y, r, fill, stroke) => {
    g.beginPath(); g.arc(x * k, y * k, r, 0, 7);
    g.fillStyle = fill; g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); }
  };

  let last = 0;
  function update(now) {
    if (!S.me || now - last < 200) return; // 每秒刷新 5 次就够了
    last = now;
    g.drawImage(base, 0, 0);
    const nav = S.nav;
    if (nav) {
      const pulse = 5 + Math.sin(now / 250) * 1.5;
      g.beginPath(); g.arc(nav.x * k, nav.y * k, pulse, 0, 7);
      g.strokeStyle = '#ffd65a'; g.lineWidth = 2; g.stroke();
    }
    for (const p of S.others.values()) dot(p.x, p.y, 2.5, '#fff', 'rgba(0,0,0,.5)');
    dot(S.me.x, S.me.y, 4, '#ff4d3a', '#fff');
  }

  return { update };
}
