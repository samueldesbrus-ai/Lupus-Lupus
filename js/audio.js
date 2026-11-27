// Petits sons synthétisés (aucun fichier à charger).
let ctx = null;
const ac = () => {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
};
addEventListener('pointerdown', () => ac(), { once: true });
addEventListener('keydown', () => ac(), { once: true });

function noise(dur, freq, gain = 0.25, q = 1) {
  const c = ac(); if (!c) return;
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
}

function tone(freq, dur, type = 'sine', gain = 0.2, glide = 0) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(); o.type = type;
  const g = c.createGain();
  const t = c.currentTime;
  o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  flip: () => noise(0.12, 2400, 0.35, 0.8),
  slide: () => noise(0.25, 900, 0.18, 0.6),
  shuffle: () => noise(0.08, 3000, 0.2, 1),
  bell: () => { tone(880, 1.6, 'sine', 0.22); tone(1320, 1.2, 'sine', 0.1); tone(660, 1.8, 'triangle', 0.08); },
  howl: () => { tone(320, 1.8, 'sawtooth', 0.04, 1.9); tone(330, 1.8, 'sine', 0.12, 1.85); },
  rooster: () => { tone(700, 0.25, 'square', 0.05, 1.3); setTimeout(() => tone(900, 0.5, 'square', 0.05, 0.7), 260); },
  bite: () => { noise(0.18, 600, 0.5, 2); tone(140, 0.3, 'sawtooth', 0.12, 0.5); },
  click: () => noise(0.04, 4000, 0.15, 2),
  vote: () => tone(520, 0.15, 'triangle', 0.15, 1.2),
};
