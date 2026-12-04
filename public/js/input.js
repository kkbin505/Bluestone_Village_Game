// 键盘 + 手机虚拟摇杆
export function createInput({ onAction, onChat, onEscape }) {
  const keys = new Set();
  const stick = { x: 0, y: 0 };
  const typing = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

  addEventListener('keydown', (e) => {
    if (typing()) {
      if (e.key === 'Escape') { document.activeElement.blur(); onEscape(true); }
      return;
    }
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === ' ' || k === 'e' || k === 'enter') { e.preventDefault(); if (!e.repeat) onAction(k); }
    if (k === 't' || k === '/') { e.preventDefault(); onChat(); }
    if (k === 'escape') onEscape();
    if (k.startsWith('arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  // 摇杆
  const el = document.getElementById('stick');
  const knob = document.getElementById('knob');
  let pid = null;
  const R = 44;
  const update = (e) => {
    const r = el.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(1, d / R);
    stick.x = m < 0.25 ? 0 : (dx / R);
    stick.y = m < 0.25 ? 0 : (dy / R);
  };
  el.addEventListener('pointerdown', (e) => { pid = e.pointerId; el.setPointerCapture(pid); update(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === pid) update(e); });
  const release = (e) => { if (e.pointerId !== pid) return; pid = null; stick.x = stick.y = 0; knob.style.transform = ''; };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);

  return {
    vector() {
      if (typing()) return [0, 0];
      let x = 0, y = 0;
      if (keys.has('arrowleft') || keys.has('a')) x -= 1;
      if (keys.has('arrowright') || keys.has('d')) x += 1;
      if (keys.has('arrowup') || keys.has('w')) y -= 1;
      if (keys.has('arrowdown') || keys.has('s')) y += 1;
      if (!x && !y) { x = stick.x; y = stick.y; }
      const len = Math.hypot(x, y);
      return len > 1 ? [x / len, y / len] : [x, y];
    },
  };
}
