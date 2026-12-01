// Moteur sonore : musiques (en flux, fondus enchaînés), ambiances en boucle selon l'heure et le lieu,
// bruitages spatialisés (volume et gauche/droite selon la distance au joueur), réglages mémorisés.
const BASE = document.documentElement.dataset.base || '';
const DIR = BASE + 'assets/sons/';

let ctx = null, master, busMusic, busAmb, busSfx, muffle;
let index = null;               // sons.json
const buffers = new Map();      // famille -> AudioBuffer
const loading = new Map();
const listener = { x: 0, z: 0 };
const prefs = { music: 0.55, sfx: 0.9, mode: 0 };   // mode : 0 tout, 1 sans musique, 2 muet
try { Object.assign(prefs, JSON.parse(localStorage.getItem('lupus-son') || '{}')); } catch { /* rien */ }

function ac() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    master = ctx.createGain();
    muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000;
    busMusic = ctx.createGain(); busAmb = ctx.createGain(); busSfx = ctx.createGain();
    busAmb.connect(muffle); busSfx.connect(muffle); muffle.connect(master);
    busMusic.connect(master); master.connect(ctx.destination);
    applyPrefs();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const unlock = () => { ac(); audio.init(); for (const m of music.els) if (m.el.paused && m.want) m.el.play().catch(() => {}); };
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);

function applyPrefs() {
  if (!ctx) return;
  const t = ctx.currentTime;
  busMusic.gain.setTargetAtTime(prefs.mode === 0 ? prefs.music : 0, t, 0.2);
  const fx = prefs.mode === 2 ? 0 : prefs.sfx;
  busSfx.gain.setTargetAtTime(fx, t, 0.2);
  busAmb.gain.setTargetAtTime(fx * 0.8, t, 0.2);
}

function loadBuf(name) {
  if (buffers.has(name)) return Promise.resolve(buffers.get(name));
  if (loading.has(name)) return loading.get(name);
  const p = fetch(DIR + name + '.mp3').then((r) => r.arrayBuffer())
    .then((a) => new Promise((res, rej) => ac().decodeAudioData(a, res, rej)))
    .then((b) => { buffers.set(name, b); return b; })
    .catch(() => null);
  loading.set(name, p);
  return p;
}

// ---------------- bruitages ----------------
// play('pas-herbe', { x, z, vol, rate, range }) : une variante au hasard, spatialisée si x/z sont donnés.
function play(fam, o = {}) {
  const c = ac(); if (!c || !index) return;
  const offs = index.effets[fam]; if (!offs) return;
  const buf = buffers.get(fam);
  if (!buf) { loadBuf(fam); return; }
  let vol = o.vol ?? 1, pan = 0;
  if (o.x !== undefined) {
    const dx = o.x - listener.x, dz = o.z - listener.z, d = Math.hypot(dx, dz), R = o.range || 700;
    if (d > R) return;
    vol *= Math.pow(1 - d / R, 1.6);
    pan = Math.max(-1, Math.min(1, dx / (R * 0.6))) * 0.85;
  }
  if (vol < 0.01) return;
  const [off, dur] = offs[o.i ?? Math.floor(Math.random() * offs.length)];
  const src = c.createBufferSource(); src.buffer = buf;
  src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.vary ?? 0.08));
  const g = c.createGain(); g.gain.value = vol;
  let node = src.connect(g);
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
  node.connect(busSfx);
  src.start(0, off, dur);
}

// ---------------- ambiances (boucles) ----------------
const amb = {};
function ambLayer(name) {
  if (amb[name]) return amb[name];
  const L = (amb[name] = { g: null, src: null });
  loadBuf(name).then((b) => {
    if (!b) return;
    const c = ac();
    L.g = c.createGain(); L.g.gain.value = 0; L.g.connect(busAmb);
    L.src = c.createBufferSource(); L.src.buffer = b; L.src.loop = true; L.src.connect(L.g); L.src.start();
  });
  return L;
}
function ambSet(name, v) {
  const L = ambLayer(name);
  if (L.g) L.g.gain.setTargetAtTime(v, ctx.currentTime, 0.8);
}

// ---------------- musiques (éléments audio en flux, fondus) ----------------
const music = {
  els: [], cur: null,
  set(name, { loop = true, vol = 1 } = {}) {
    if (!ac()) return;
    if (this.cur && this.cur.name === name) { this.cur.vol = vol; this.fade(this.cur, vol, 1.5); return; }
    if (this.cur) { const old = this.cur; this.fade(old, 0, 2.5); setTimeout(() => { old.el.pause(); old.want = false; }, 2700); }
    this.cur = name ? this.start(name, loop, vol) : null;
  },
  start(name, loop, vol) {
    const el = new Audio(DIR + name + '.mp3');
    el.crossOrigin = 'anonymous'; el.preload = 'auto';
    const m = { name, el, loop, vol, g: ctx.createGain(), want: true };
    m.g.gain.value = 0;
    try { ctx.createMediaElementSource(el).connect(m.g); } catch { /* lecture directe */ }
    m.g.connect(busMusic);
    el.play().catch(() => {});
    this.fade(m, vol, 2.5);
    this.els = this.els.filter((x) => x.want || !x.el.paused).concat(m);
    return m;
  },
  fade(m, v, s) { m.g.gain.cancelScheduledValues(ctx.currentTime); m.g.gain.setTargetAtTime(v, ctx.currentTime, s / 3); },
  tick() {   // relance en fondu juste avant la fin, pour boucler sans silence
    const m = this.cur;
    if (!m || !m.loop || !m.el.duration) return;
    if (m.el.currentTime > m.el.duration - 4 && !m.relayed) {
      m.relayed = true;
      const old = m; this.fade(old, 0, 3.5); setTimeout(() => { old.el.pause(); old.want = false; }, 3800);
      this.cur = this.start(m.name, true, m.vol);
    }
  },
};

export const audio = {
  async init() {
    if (index) return;
    if (!this._p) this._p = fetch(DIR + 'sons.json').then((r) => r.json()).then((j) => {
      index = j;
      for (const f of ['pas-herbe', 'pas-pave', 'porte-ouvre', 'porte-ferme', 'carte', 'melange', 'cloche', 'hurlement', 'transfo', 'bouscule']) loadBuf(f);
    }).catch(() => {});
    return this._p;
  },
  play,
  // coupe tous les sons du jeu (pendant la cinématique d'intro)
  hush(on) { if (!ctx) return; master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, 0.25); },
  listen(x, z) { listener.x = x; listener.z = z; },
  // scène : { mood: 'menu'|'jour'|'nuit'|'conseil'|'village'|'loups', n, forest, river, inside }
  scene(s) {
    if (!ctx || !index) return;
    const MUS = { menu: ['musique-jour', 0.55], jour: ['musique-jour', 0.85], nuit: ['musique-nuit', 0.9], conseil: ['musique-conseil', 0.85], village: ['musique-village', 1], loups: ['musique-loups', 1] };
    const [mname, mvol] = MUS[s.mood] || [null, 0];
    music.set(mname, { loop: !(s.mood === 'village' || s.mood === 'loups'), vol: mvol * (s.inside ? 0.7 : 1) });
    music.tick();
    const outdoor = s.mood === 'jour' || s.mood === 'nuit';
    ambSet('amb-jour', outdoor ? (1 - s.n) * 0.9 : 0);
    ambSet('amb-nuit', outdoor ? s.n * 1 : 0);
    ambSet('amb-foret', outdoor ? s.forest * 0.9 : 0);
    ambSet('amb-riviere', outdoor ? s.river * 0.8 : 0);
    muffle.frequency.setTargetAtTime(s.inside ? 650 : 20000, ctx.currentTime, 0.3);
  },
  get mode() { return prefs.mode; },
  cycleMode() { prefs.mode = (prefs.mode + 1) % 3; try { localStorage.setItem('lupus-son', JSON.stringify(prefs)); } catch { /* rien */ } applyPrefs(); return prefs.mode; },
};

// ---------------- petits sons synthétisés (repli) ----------------
function tone(freq, dur, type = 'sine', gain = 0.2, glide = 0) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(); o.type = type;
  const g = c.createGain(); const t = c.currentTime;
  o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(busSfx); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  flip: () => play('carte', { vol: 0.8 }),
  slide: () => play('carte', { vol: 0.35, rate: 0.8 }),
  shuffle: () => play('melange', { vol: 0.7 }),
  bell: () => play('cloche', { vol: 0.8, vary: 0 }),
  howl: (x, z) => play('hurlement', x === undefined ? { vol: 0.7 } : { x, z, range: 3200, vol: 0.9 }),
  bite: () => { tone(140, 0.25, 'sawtooth', 0.1, 0.5); play('bouscule', { vol: 0.6, rate: 0.7 }); },
  click: () => tone(1800, 0.05, 'triangle', 0.06, 0.8),
  vote: () => tone(520, 0.15, 'triangle', 0.12, 1.2),
  rooster: () => {},
};
