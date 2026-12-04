// 海浪声：用 WebAudio 合成（褐噪声 + 低通 + 缓慢起伏），不需要音频文件
let ac = null, nodes = null;

// 浏览器要求先有一次用户操作才能出声：在任意点击/按键时调用
export function unlockAudio() {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
  } catch { /* 不支持就算了 */ }
}

// 小狗叫声：两声“汪汪”。音高下滑的锯齿波过带通滤波，再加一点噪声显得毛糙。
export function playBark(vol = 1) {
  if (!ac || ac.state !== 'running' || vol <= 0.02) return;
  const t0 = ac.currentTime + 0.02;
  for (const dt of [0, 0.28]) woof(t0 + dt, Math.min(1, vol));
}
function woof(t, vol) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.45 * vol, t + 0.012);
  out.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
  out.connect(ac.destination);

  const o = ac.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(760, t);
  o.frequency.exponentialRampToValueAtTime(390, t + 0.14);
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 950; bp.Q.value = 1.4;
  o.connect(bp).connect(out);
  o.start(t); o.stop(t + 0.2);

  const len = Math.floor(ac.sampleRate * 0.12);
  const nb = ac.createBuffer(1, len, ac.sampleRate);
  const d = nb.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const n = ac.createBufferSource(); n.buffer = nb;
  const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1600; nf.Q.value = 0.8;
  const ng = ac.createGain(); ng.gain.value = 0.35;
  n.connect(nf).connect(ng).connect(out);
  n.start(t);
}

export function getAudioContext() {
  unlockAudio();
  return ac;
}

export function startWaves() {
  if (!ac || nodes) return;
  const len = ac.sampleRate * 6;
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  }
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
  const swell = ac.createGain(); swell.gain.value = 0.55;
  const lfo = ac.createOscillator(); lfo.frequency.value = 0.11;     // 约 9 秒一次浪
  const lfoGain = ac.createGain(); lfoGain.gain.value = 0.4;
  const lfo2 = ac.createOscillator(); lfo2.frequency.value = 0.37;
  const lfo2Gain = ac.createGain(); lfo2Gain.gain.value = 180;
  const out = ac.createGain(); out.gain.value = 0;
  lfo.connect(lfoGain).connect(swell.gain);
  lfo2.connect(lfo2Gain).connect(lp.frequency);
  src.connect(lp).connect(swell).connect(out).connect(ac.destination);
  src.start(); lfo.start(); lfo2.start();
  out.gain.linearRampToValueAtTime(0.5, ac.currentTime + 2.5);
  nodes = { src, lfo, lfo2, out };
}

export function stopWaves() {
  if (!nodes) return;
  const n = nodes;
  nodes = null;
  n.out.gain.cancelScheduledValues(ac.currentTime);
  n.out.gain.setValueAtTime(n.out.gain.value, ac.currentTime);
  n.out.gain.linearRampToValueAtTime(0, ac.currentTime + 1.2);
  setTimeout(() => { n.src.stop(); n.lfo.stop(); n.lfo2.stop(); }, 1400);
}
