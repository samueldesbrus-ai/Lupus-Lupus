// Affichage 2D du grand village : sol en papier découpé, bâtiments et arbres triés par profondeur,
// villageois en planches 8 directions, cycle de lumière (aube, plein jour, heure dorée, crépuscule, nuit),
// ombres qui tournent avec le soleil, lune et son halo, lanternes, fenêtres, loup-garou.
import { CARTE } from './carte.js?v=20261204142616';
import { MAP, HOUSES } from './world2d.js?v=20261204142616';

const BASE = document.documentElement.dataset.base || '';
const CELL = 192, PIVOT_X = 96, PIVOT_Y = 171;   // planches réduites à 192 px
const K = 0.86;                                   // taille des personnages dans le décor
const S = (CELL / 256) * K;
const ANIMS = { repos: { cols: 4, dur: [520, 120, 520, 110] }, marche: { cols: 8, dur: [95, 95, 95, 95, 95, 95, 95, 95] } };
const HAND_X = [15.8, 16, 5, 13.7, 15.4, -13, -4.3, -15.9];
const HAND_Y = 228 - 147;
const BEHIND = [false, false, false, true, true, true, false, false];
const LIT_ALWAYS = new Set(['halle', 'moulin', 'herboristerie']);
const MOON = { x: MAP.w * 0.56, z: -650 };       // la lune, fixe dans le ciel au nord du village
const PLACE_Z = CARTE.place.z;
export const NPC = { cart: { x: 1392, z: 1300 }, ped: { x: 1505, z: 1316 } };   // le colporteur et sa charrette, sur la place
const GROUND = new Set(['pierres-levees', 'camp-chasse', 'etang', 'champ-ble', 'filet-peche']);   // posés au sol, jamais devant les personnages

const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = BASE + src; });
// Image décodée une fois pour toutes (ImageBitmap) : le navigateur ne la redécode plus à chaque image.
async function toBitmap(img, sx = 0, sy = 0, sw = img && img.width, sh = img && img.height) {
  if (!img) return null;
  try { if (self.createImageBitmap) return await createImageBitmap(img, sx, sy, sw, sh); } catch { /* repli ci-dessous */ }
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
}
const loadBmp = (src) => load(src).then((i) => toBitmap(i));
// Planche découpée en 8 bandes (une par direction) : seule la bande utilisée occupe la carte graphique.
const loadRows = (src) => load(src).then((i) => i ? Promise.all(Array.from({ length: 8 }, (_, r) => toBitmap(i, 0, r * CELL, i.width, CELL))) : null);
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------- Ambiances : la lumière raconte l'heure ----------------
// heure, nuit (planches de nuit), teinte multipliée, obscurité, lueur d'horizon, force, ombres, brume, poussières, lucioles, rayons
const KEYS = [
  [0.0, 1.0, '#9890d6', 0.56, '#3a2f7a', 0.0, 0.10, 0.0, 0.0, 1.0, 0.0],
  [4.4, 1.0, '#9890d6', 0.56, '#3a2f7a', 0.0, 0.10, 0.15, 0.0, 0.8, 0.0],
  [5.3, 0.8, '#b9a6d8', 0.42, '#d98a9a', 0.25, 0.06, 0.55, 0.0, 0.3, 0.0],
  [6.2, 0.22, '#f8c4bc', 0.06, '#ff9f7a', 0.5, 0.14, 0.7, 0.2, 0.0, 0.75],
  [7.6, 0.04, '#fff0dc', 0.0, '#ffd9a0', 0.2, 0.22, 0.3, 0.6, 0.0, 0.55],
  [10.0, 0.0, '#ffffff', 0.0, '#fff6d8', 0.04, 0.25, 0.0, 0.5, 0.0, 0.3],
  [15.5, 0.0, '#fff8ee', 0.0, '#ffe6b0', 0.08, 0.25, 0.0, 0.5, 0.0, 0.35],
  [17.6, 0.0, '#ffd096', 0.0, '#ffa050', 0.38, 0.28, 0.0, 0.75, 0.0, 0.85],
  [19.0, 0.25, '#f2a48e', 0.10, '#ff7f5a', 0.42, 0.2, 0.0, 0.3, 0.45, 0.85],
  [20.0, 0.65, '#b98ab8', 0.36, '#c45e86', 0.3, 0.08, 0.1, 0.0, 0.85, 0.2],
  [21.0, 1.0, '#9890d6', 0.56, '#3a2f7a', 0.0, 0.10, 0.0, 0.0, 1.0, 0.0],
  [24.0, 1.0, '#9890d6', 0.56, '#3a2f7a', 0.0, 0.10, 0.0, 0.0, 1.0, 0.0],
].map((k) => [k[0], k[1], hex(k[2]), k[3], hex(k[4]), ...k.slice(5)]);

export function ambiance(h) {
  h = ((h % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = smooth(0, 1, (h - a[0]) / (b[0] - a[0]));
  const L = (j) => a[j] + (b[j] - a[j]) * f;
  // soleil : de l'est (matin) à l'ouest (soir) ; lune : de 19 h 30 à 5 h 30
  const sunP = clamp01((h - 6) / 14);
  const mh = (h - 19.5 + 24) % 24;
  const moonP = clamp01(mh / 10);
  const moon = mh < 10 ? smooth(0, 0.6, mh) * smooth(10, 9.2, mh) : 0;
  return {
    h, n: L(1), grade: mix(a[2], b[2], f), dark: L(3), horizon: mix(a[4], b[4], f), hA: L(5),
    shadowA: L(6), mist: L(7), motes: L(8), fireflies: L(9), rays: L(10),
    sunP, sunK: (sunP - 0.5) * 2.6, moon, moonP,
  };
}

export class Renderer2D {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.q = 1;            // qualité adaptative (baisse si les images tardent)
    this.perf = { ema: 16, slow: 0, fast: 0 };
    this.dark = document.createElement('canvas');
    this.dctx = this.dark.getContext('2d');
    this.glow = document.createElement('canvas');
    this.gctx = this.glow.getContext('2d');
    this.low = false;     // mode « rapide » : moins d'effets
    this.anim = new Map();
    this.wolfFx = new Map();     // id -> { on, t, face }
    this.parts = [];             // confettis, éclats
    this.paws = [];              // empreintes de loup
    this.lastPaw = new Map();
    this.camX = MAP.w / 2; this.camY = MAP.h / 2; this.zoom = 0;
    this.motes = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * 6 }));
    this.flies = Array.from({ length: 14 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6, s: 0.6 + Math.random() * 0.8 }));
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  async load() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const [villagers, meta] = await Promise.all([
        fetch(BASE + 'assets/sprites/villagers.json').then((r) => r.json()),
        fetch(BASE + 'assets/monde/meta.json').then((r) => r.json()),
      ]);
      this.villagers = villagers; this.meta = meta;
      // sol en tuiles de 800 px
      this.tiles = [];
      const jobs = [];
      for (let ty = 0; ty * 800 < MAP.h; ty++) for (let tx = 0; tx * 800 < MAP.w; tx++) {
        const t = { x: tx * 800, y: ty * 800 };
        this.tiles.push(t);
        jobs.push(loadBmp(`assets/monde/sol-jour-${tx}-${ty}.webp`).then((i) => { t.day = i; }));
        jobs.push(loadBmp(`assets/monde/sol-nuit-${tx}-${ty}.webp`).then((i) => { t.night = i; }));
      }
      // éléments découpés
      const kinds = new Set([...CARTE.buildings.map((b) => b.kind), ...CARTE.props.map((p) => p.kind), 'pont']);
      this.img = {};
      for (const k of kinds) {
        const o = (this.img[k] = {});
        jobs.push(loadBmp(`assets/monde/${k}-jour.webp`).then((i) => { o.day = i; }));
        jobs.push(loadBmp(`assets/monde/${k}-nuit.webp`).then((i) => { o.night = i; }));
        if (meta[k]?.wins?.length) jobs.push(loadBmp(`assets/monde/${k}-vitres.webp`).then((i) => { o.glass = i; }));
      }
      this.sheets = {};
      for (const v of villagers) {
        const o = (this.sheets[v.id] = {});
        jobs.push(loadRows(`assets/sprites/${v.id}/repos.webp`).then((i) => { o.repos = i; }));
        jobs.push(loadRows(`assets/sprites/${v.id}/marche.webp`).then((i) => { o.marche = i; }));
      }
      // loup-garou animé : debout / course (6 images) / attaque (4 images), vu de face, de dos, de profil
      this.wolf = {};
      this.wolfInfo = await fetch(BASE + 'assets/loup/loup.json').then((r) => r.json()).catch(() => ({}));
      for (const k of Object.keys(this.wolfInfo)) jobs.push(loadBmp(`assets/loup/${k}.webp`).then((i) => { this.wolf[k] = i; }));
      // roue du moulin et portes animées
      jobs.push(loadBmp('assets/monde/moulin-roue.webp').then((i) => { this.wheel = i; }));
      this.npcImg = {};
      for (const k of ['charrette-jour', 'charrette-nuit', 'colporteur-face', 'colporteur-parle']) jobs.push(loadBmp(`assets/monde/${k}.webp`).then((i) => { this.npcImg[k] = i; }));
      this.doorImg = {};
      for (const [k, m] of Object.entries(meta)) if (m.door) {
        const o = (this.doorImg[k] = {});
        jobs.push(loadBmp(`assets/monde/${k}-battant.webp`).then((i) => { o.day = i; }));
        jobs.push(loadBmp(`assets/monde/${k}-battant-nuit.webp`).then((i) => { o.night = i; }));
        jobs.push(loadBmp(`assets/monde/${k}-ouverture.webp`).then((i) => { o.open = i; }));
      }
      jobs.push(load('assets/ui/ico-porte.webp').then((i) => { this.icoDoor = i; }));
      await Promise.all(jobs);
      this.buildStatics();
    })();
    return this.ready;
  }

  buildStatics() {
    const st = [];
    const meta = this.meta;
    const houseIdx = new Map(HOUSES.map((h, i) => [h.id, i]));
    for (const b of CARTE.buildings) {
      const m = meta[b.kind];
      st.push({ ...b, im: this.img[b.kind], w: m.w * b.s, h: m.h * b.s, foot: m.foot * b.s, base: b.z - 10, solid: true, tall: true, wins: m.wins || [], house: houseIdx.get(b.id), door: m.door, wheel: m.wheel });
    }
    const p = CARTE.bridge, pm = meta.pont;
    st.push({ ...p, kind: 'pont', im: this.img.pont, w: pm.w, h: pm.h, foot: pm.foot, base: -1e6, wins: [] });
    for (const q of CARTE.props) {
      const m = meta[q.kind];
      const tree = /sapin|pin|chene|bouleau/.test(q.kind);
      const ground = GROUND.has(q.kind);
      st.push({ ...q, im: this.img[q.kind], w: m.w * q.s, h: m.h * q.s, foot: m.foot * q.s, base: ground ? -1e6 + q.z : q.z - (tree ? 6 : 4), tall: tree || /buisson|fougere/.test(q.kind), wins: [] });
    }
    this.statics = st;
    // silhouettes pour les ombres portées
    this.sil = {};
    for (const k of Object.keys(this.img)) {
      const i = this.img[k].day; if (!i) continue;
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const x = c.getContext('2d'); x.drawImage(i, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#2a1d3f'; x.fillRect(0, 0, c.width, c.height);
      this.sil[k] = c;
    }
  }

  skinId(i) { return this.villagers[(i || 0) % this.villagers.length].id; }

  resize() {
    // Plafond de pixels : un écran Retina de portable ferait sinon 6 fois plus de travail qu'un téléphone.
    // Pleine définition jusqu'à ~6,5 Mpx (plein écran d'un MacBook) ; la qualité adaptative redescend si besoin.
    const MAXPX = (this.low ? 1.2e6 : 6.5e6) * this.q;
    this.W = innerWidth; this.H = innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.W * this.H * dpr * dpr > MAXPX) dpr = Math.sqrt(MAXPX / (this.W * this.H));
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    this.dark.width = this.glow.width = Math.ceil(this.cv.width / 2); this.dark.height = this.glow.height = Math.ceil(this.cv.height / 2);
    this.dpr = dpr;
  }

  setLow(on) { this.low = on; this.q = 1; this.resize(); }

  // Ajuste la qualité selon le temps réel entre deux images.
  adapt(frameMs) {
    const p = this.perf;
    p.ema += (frameMs - p.ema) * 0.1;
    if (p.ema > 26 && this.q > 0.2) { if (++p.slow > 45) { this.q *= 0.8; p.slow = 0; this.resize(); } } else p.slow = 0;
    if (p.ema < 19 && this.q < 1) { if (++p.fast > 240) { this.q = Math.min(1, this.q * 1.15); p.fast = 0; this.resize(); } } else p.fast = 0;
  }

  tick(id, moving, dt) {
    let a = this.anim.get(id);
    if (!a) { a = { anim: 'repos', frame: 0, t: 0 }; this.anim.set(id, a); }
    const want = moving ? 'marche' : 'repos';
    if (want !== a.anim) { a.anim = want; a.frame = 0; a.t = 0; }
    const s = ANIMS[a.anim];
    a.t += dt * 1000;
    while (a.t > s.dur[a.frame]) { a.t -= s.dur[a.frame]; a.frame = (a.frame + 1) % s.cols; }
    return a;
  }

  handPos(w) {
    const a = this.anim.get(w.id) || { anim: 'repos', frame: 0 };
    const swing = a.anim === 'marche' ? Math.sin((a.frame / 8) * Math.PI * 2) : 0;
    const prof = w.dir === 2 || w.dir === 6 ? 1 : w.dir % 2 ? 0.5 : 0.15;
    return [w.x + HAND_X[w.dir] * S + swing * 7 * prof * (w.dir >= 4 ? -1 : 1), w.z - HAND_Y * S + Math.abs(swing) * 1.5];
  }

  drawSprite(w, alpha = 1) {
    const a = this.anim.get(w.id) || { anim: 'repos', frame: 0 };
    const img = this.sheets[w.skin][a.anim][w.dir];
    const size = CELL * K, ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, a.frame * CELL, 0, CELL, CELL, w.x - PIVOT_X * K, w.z - PIVOT_Y * K, size, size);
    ctx.globalAlpha = 1;
  }

  // Ondes sonores à côté du nom : ce joueur parle (vocal de proximité)
  drawVoice(ctx, x, y, k, t) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fae8c4';
    ctx.fillStyle = '#fae8c4';
    ctx.shadowColor = 'rgba(23, 27, 56, 0.8)'; ctx.shadowBlur = 4;
    ctx.beginPath(); ctx.arc(x + 3, y, 3, 0, Math.PI * 2); ctx.fill();
    for (let i = 1; i <= 2; i++) {
      const a = Math.max(0, Math.min(1, k * 1.6 - (i - 1) * 0.5)) * (0.75 + 0.25 * Math.sin(t * 12 + i));
      if (a <= 0.05) continue;
      ctx.globalAlpha = a; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(x + 3, y, 3 + i * 5, -0.8, 0.8); ctx.stroke();
    }
    ctx.restore();
  }

  drawLantern(w, t) {
    const [hx, hz] = this.handPos(w);
    const a = this.anim.get(w.id);
    const walk = a && a.anim === 'marche';
    const sw = Math.sin(t * (walk ? 9 : 2)) * (walk ? 0.22 : 0.05);
    const ctx = this.ctx;
    ctx.save(); ctx.translate(hx, hz); ctx.rotate(sw);
    ctx.strokeStyle = '#3a2a2a'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 3); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 5, 3.2, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#6b2f3a';
    ctx.beginPath(); ctx.moveTo(-6.5, 5); ctx.lineTo(6.5, 5); ctx.lineTo(4, 8.5); ctx.lineTo(-4, 8.5); ctx.fill();
    ctx.fillStyle = '#4a2a35'; ctx.beginPath(); ctx.roundRect(-5.5, 8, 11, 14, 2.5); ctx.fill();
    ctx.fillStyle = w.lanternLit ? '#ffbf62' : '#5d4a5a';
    ctx.beginPath(); ctx.roundRect(-3.6, 10, 7.2, 10, 2); ctx.fill();
    if (w.lanternLit) { ctx.fillStyle = '#fae8c4'; ctx.beginPath(); ctx.ellipse(0, 16, 1.8, 3, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  drawCorpse(b) {
    const ctx = this.ctx, img = this.sheets[b.skin].repos[0], size = CELL * K;
    ctx.save(); ctx.translate(b.x, b.z);
    ctx.fillStyle = 'rgba(40, 14, 40, 0.32)';
    ctx.beginPath(); ctx.ellipse(0, 0, 54, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(137, 55, 72, 0.55)';
    ctx.beginPath(); ctx.ellipse(18, 4, 24, 8, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(this.corpseImg(b.skin, img), -PIVOT_X * K - 8, -PIVOT_Y * K + 12, size, size);
    ctx.restore();
  }

  corpseImg(skin, img) {
    this.corpses = this.corpses || {};
    if (!this.corpses[skin]) {
      const c = document.createElement('canvas'); c.width = c.height = CELL;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0, CELL, CELL, 0, 0, CELL, CELL);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(82, 54, 109, 0.45)'; x.fillRect(0, 0, CELL, CELL);
      this.corpses[skin] = c;
    }
    return this.corpses[skin];
  }

  // ---------- loup-garou ----------
  // Pose du loup : attaque juste après la transformation, course en mouvement, debout à l'arrêt.
  wolfPose(w, t) {
    const fx = this.wolfFx.get(w.id);
    const d = w.dir;
    let view = d === 0 ? 'face' : d === 4 ? 'dos' : 'profil';
    const age = t - fx.t;
    if (age < 0.5) return { name: `attaque-${1 + Math.min(3, Math.floor(age / 0.125))}`, view: 'profil' };
    if (w.moving) return { name: `course-${view}-${1 + (Math.floor(t * 11) % 6)}`, view };
    return { name: `debout-${view}`, view };
  }
  drawWolf(w, t) {
    const fx = this.wolfFx.get(w.id);
    const P = this.wolfPose(w, t);
    const img = this.wolf[P.name] || this.wolf['debout-face'];
    const SZ = 270;
    const face = P.view === 'profil' ? fx.face : 1;
    const grow = clamp01((t - fx.t) / 0.35);
    const pop = grow < 1 ? 0.55 + 0.45 * (1 - (1 - grow) ** 3) + Math.sin(grow * Math.PI) * 0.12 : 1;
    const bob = w.moving ? -Math.abs(Math.sin(t * 11 * Math.PI / 3)) * 4 : Math.sin(t * 2.4) * 1.5;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(w.x, w.z + bob);
    ctx.scale(face * pop, pop);
    ctx.drawImage(img, -SZ / 2, -SZ * 0.98, SZ, SZ);
    ctx.restore();
    const info = this.wolfInfo[P.name] || {};
    let eye = info.eye;
    if (!eye && P.view !== 'dos') eye = P.view === 'face' ? [0.5, (info.top || 0.25) + 0.1] : [0.8, (info.top || 0.4) + 0.07];
    const rim = { img, x: w.x, z: w.z + bob, sx: face * pop, sy: pop, SZ, age: t - fx.t };
    return { rim, ex: eye ? w.x + face * (eye[0] - 0.5) * SZ * pop : null, ez: eye ? w.z + bob - (0.98 - eye[1]) * SZ * pop : null };
  }

  // Porte qui s'ouvre puis se referme (quelqu'un entre ou sort)
  openDoor(id, t) { (this.doors = this.doors || new Map()).set(id, t); }
  doorOpen(id, t) {
    const t0 = this.doors?.get(id); if (t0 === undefined) return 0;
    const a = t - t0;
    if (a > 1.3) { this.doors.delete(id); return 0; }
    const e = (x) => x * x * (3 - 2 * x);
    return a < 0.3 ? e(a / 0.3) : a < 0.9 ? 1 : e(1 - (a - 0.9) / 0.4);
  }

  shock(x, z) { (this.shocks = this.shocks || []).push({ x, z, t: 0 }); }

  burst(x, z, n, cols) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 240;
      this.parts.push({ x, z: z - 60, vx: Math.cos(a) * v, vz: Math.sin(a) * v * 0.7 - 120, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: 4 + Math.random() * 7, life: 0.9 + Math.random() * 0.6, t: 0, c: cols[i % cols.length] });
    }
  }

  // view : { walkers, bodies, amb, focus, pull, myId, litHouses:Set, t, dt, meDead, lightR, homeIdx, compass }
  draw(v) {
    const t0 = performance.now();
    this._draw(v);
    this.drawMs = (this.drawMs || 0) * 0.9 + (performance.now() - t0) * 0.1;
  }

  _draw(v) {
    const { ctx, cv } = this;
    const A = v.amb, n = A.n, t = v.t, dt = v.dt;
    const W = cv.width, H = cv.height;
    // ---------- caméra
    const normal = (this.W < this.H ? Math.max(this.W / 560, this.H / 980) : Math.max(this.W / 1400, this.H / 820)) * this.dpr;
    const far = Math.max(W / 2000, H / 1400);
    const scale = normal + (far - normal) * v.pull;
    const vw = W / scale, vh = H / scale;
    const fx = v.focus.x, fz = v.focus.z - 40;
    const tx = Math.max(vw / 2, Math.min(MAP.w - vw / 2, fx));
    const ty = Math.max(vh / 2, Math.min(MAP.h - vh / 2, fz));
    if (!this.zoom) { this.camX = tx; this.camY = ty; this.zoom = 1; }
    this.camX += (tx - this.camX) * Math.min(1, dt * 6);
    this.camY += (ty - this.camY) * Math.min(1, dt * 6);
    let ox = Math.max(0, Math.min(MAP.w - vw, this.camX - vw / 2)), oy = Math.max(0, Math.min(MAP.h - vh, this.camY - vh / 2));
    if (this.shake > 0) {   // secousse (bousculade)
      const k = this.shake * 14; ox += (Math.random() - 0.5) * k; oy += (Math.random() - 0.5) * k;
      this.shake = Math.max(0, this.shake - dt);
    }
    const world = () => ctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
    const toScreen = (x, z) => [(x - ox) * scale, (z - oy) * scale];
    const inView = (x0, y0, x1, y1) => x1 > ox && x0 < ox + vw && y1 > oy && y0 < oy + vh;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#245754'; ctx.fillRect(0, 0, W, H);
    world();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';

    // ---------- sol
    for (const tl of this.tiles) {
      if (!inView(tl.x, tl.y, tl.x + 800, tl.y + 800)) continue;
      if (n < 0.99 && tl.day) ctx.drawImage(tl.day, tl.x, tl.y);
      if (n > 0.01 && tl.night) { ctx.globalAlpha = n; ctx.drawImage(tl.night, tl.x, tl.y); ctx.globalAlpha = 1; }
    }
    // empreintes
    this.paws = this.paws.filter((p) => t - p.t < 50);
    for (const p of this.paws) {
      if (!inView(p.x - 10, p.z - 10, p.x + 10, p.z + 10)) continue;
      ctx.save(); ctx.translate(p.x, p.z); ctx.rotate(p.a); ctx.scale(1, 0.7);
      ctx.globalAlpha = 0.55 * (1 - (t - p.t) / 50);
      ctx.fillStyle = '#3a1f4a';
      ctx.beginPath(); ctx.ellipse(0, 3, 6, 5, 0, 0, Math.PI * 2); ctx.fill();
      for (const [dx, dy] of [[-6, -5], [-2, -8], [2, -8], [6, -5]]) { ctx.beginPath(); ctx.ellipse(dx, dy, 2, 2.6, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (const b of v.bodies) this.drawCorpse(b);

    // ---------- éléments visibles
    const vis = this.statics.filter((s) => inView(s.x - s.w / 2 - 120, s.z - s.foot - 20, s.x + s.w / 2 + 120, s.z + s.h - s.foot + 30));
    // ombres portées : soleil le jour, lune la nuit
    const shA = A.shadowA * (v.meDead ? 0.7 : 1);
    if (shA > 0.01 && !this.low) {
      const kx = n > 0.6 ? Math.max(-1.2, Math.min(1.2, (this.camX - MOON.x) / 1400)) : A.sunK;
      const kz = n > 0.6 ? -0.22 : 0.22 + Math.abs(A.sunK) * 0.06;
      ctx.globalAlpha = shA;
      for (const s of vis) {
        const sil = this.sil[s.kind]; if (!sil || s.kind === 'pont') continue;
        ctx.save();
        ctx.transform(1, 0, -kx * 0.55, kz, s.x, s.z);
        if (s.flip) ctx.scale(-1, 1);
        ctx.drawImage(sil, -s.w / 2, -s.foot, s.w, s.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      world();
    }

    // ---------- personnages + éléments triés
    const items = vis.map((s) => ({ y: s.base, s }));
    // arbres et maisons devant son propre personnage : on les rend transparents pour ne pas le perdre de vue
    const meW = v.walkers.find((w) => w.id === v.myId && !w.ghost);
    for (const w of v.walkers) items.push({ y: w.z, w });
    if (v.npc) { items.push({ y: NPC.cart.z - 10, cart: true }); items.push({ y: NPC.ped.z, ped: true }); }
    items.sort((a, b) => a.y - b.y);
    const night = n > 0.5;
    const eyes = [];
    const unlit = (s) => s.wins.length && n > 0.02 && !(LIT_ALWAYS.has(s.kind) || (s.house !== undefined && v.litHouses.has(s.house)));
    for (const it of items) {
      if (it.cart || it.ped) {   // le colporteur et sa charrette (jours d'épreuve)
        const M = this.meta[it.cart ? 'charrette' : 'colporteur'], P = it.cart ? NPC.cart : NPC.ped;
        const bob = it.ped ? 1 + Math.sin(t * 2.1) * 0.012 : 1;
        ctx.save(); ctx.translate(P.x, P.z);
        ctx.fillStyle = 'rgba(42, 29, 63, 0.25)'; ctx.beginPath(); ctx.ellipse(0, -2, M.w * 0.42, 12, 0, 0, Math.PI * 2); ctx.fill();
        ctx.scale(1, bob);
        const im = it.cart ? this.npcImg['charrette-jour'] : this.npcImg[v.npc.talking ? 'colporteur-parle' : 'colporteur-face'];
        if (im) {
          ctx.drawImage(im, -M.w / 2, -M.foot, M.w, M.h);
          const night = it.cart ? this.npcImg['charrette-nuit'] : this.tinted(im).night;
          if (n > 0.01 && night) { ctx.globalAlpha = n * (it.cart ? 1 : 0.7); ctx.drawImage(night, -M.w / 2, -M.foot, M.w, M.h); ctx.globalAlpha = 1; }
        }
        ctx.restore();
        continue;
      }
      const s = it.s;
      if (s) {
        ctx.save();
        ctx.translate(s.x, s.z);
        if (s.flip) ctx.scale(-1, 1);
        let hide = 1;
        if (meW && s.tall && s.base > meW.z && Math.abs(meW.x - s.x) < s.w * 0.36 && meW.z - 40 > s.z - s.foot * 0.95 && meW.z - 40 < s.z) hide = s.kind === 'halle' || s.house !== undefined ? 0.55 : 0.4;
        s.fa = (s.fa ?? 1) + (hide - (s.fa ?? 1)) * Math.min(1, dt * 8);
        const fa = s.fa > 0.98 ? 1 : s.fa;
        ctx.globalAlpha = fa;
        if (n < 0.99 && s.im.day) ctx.drawImage(s.im.day, -s.w / 2, -s.foot, s.w, s.h);
        ctx.globalAlpha = 1;
        if (n > 0.01 && s.im.night) {
          ctx.globalAlpha = n * fa; ctx.drawImage(s.im.night, -s.w / 2, -s.foot, s.w, s.h);
          if (unlit(s)) {   // volets clos : vitres éteintes
            ctx.fillStyle = '#211c4f';
            for (const [wx, wy, ww, wh] of s.wins) { ctx.beginPath(); ctx.roundRect(-s.w / 2 + (wx - 1) * s.s, -s.foot + (wy - 1) * s.s, (ww + 2) * s.s, (wh + 2) * s.s, 2); ctx.fill(); }
          }
          ctx.globalAlpha = 1;
        }
        if (s.wheel && this.wheel) {   // la roue du moulin tourne
          const W0 = s.wheel;
          ctx.save(); ctx.translate(-s.w / 2 + W0.cx * s.s, -s.foot + W0.cy * s.s); ctx.rotate(t * 0.7);
          ctx.drawImage(this.wheel, -W0.r * s.s, -W0.r * s.s, W0.r * 2 * s.s, W0.r * 2 * s.s);
          if (n > 0.01) { ctx.globalAlpha = n * 0.75; ctx.drawImage(this.tinted(this.wheel).night, -W0.r * s.s, -W0.r * s.s, W0.r * 2 * s.s, W0.r * 2 * s.s); }
          ctx.restore(); ctx.globalAlpha = 1;
        }
        const op = s.door ? this.doorOpen(s.id, t) : 0;
        if (op > 0.001) {   // le battant pivote sur ses gonds et laisse voir l'intérieur
          const D = s.door, di = this.doorImg[s.kind];
          const x0 = -s.w / 2 + D.x * s.s, y0 = -s.foot + D.y * s.s, dw = D.w * s.s, dh = D.h * s.s;
          ctx.drawImage(di.open, x0, y0, dw, dh);
          if (n > 0.01) { ctx.globalAlpha = n * 0.55; ctx.drawImage(this.tinted(di.open).night, x0, y0, dw, dh); ctx.globalAlpha = 1; }
          const ang = op * 1.35, hx = D.hinge === 'd' ? x0 + dw : x0;
          ctx.save();
          ctx.translate(hx, y0);
          ctx.transform(Math.cos(ang), (D.hinge === 'd' ? 1 : -1) * Math.sin(ang) * 0.12, 0, 1, 0, 0);
          const bx = D.hinge === 'd' ? -dw : 0;
          ctx.filter = 'none';
          ctx.drawImage(n < 0.5 ? di.day : di.night, bx, 0, dw, dh);
          ctx.globalAlpha = 0.25 * op; ctx.fillStyle = '#171b38'; ctx.fillRect(bx, 0, dw, dh);   // le battant s'assombrit en tournant
          ctx.restore(); ctx.globalAlpha = 1;
        }
        ctx.restore();
        continue;
      }
      const w = it.w;
      // ombre au sol, étirée par le soleil
      if (!w.ghost) {
        const kx = n > 0.6 ? Math.max(-1.2, Math.min(1.2, (w.x - MOON.x) / 1400)) : A.sunK;
        ctx.fillStyle = `rgba(42, 29, 63, ${0.18 + shA * 0.5})`;
        ctx.beginPath(); ctx.ellipse(w.x - kx * 14, w.z - 2, 24 + Math.abs(kx) * 10, 9, 0, 0, Math.PI * 2); ctx.fill();
      }
      const fxs = this.wolfFx.get(w.id);
      if (fxs && fxs.on) {
        const e = this.drawWolf(w, t);
        eyes.push(e);
        // empreintes
        const lp = this.lastPaw.get(w.id);
        if (w.moving && (!lp || Math.hypot(w.x - lp.x, w.z - lp.z) > 30)) {
          const side = lp ? -lp.side : 1;
          const a = lp ? Math.atan2(w.z - lp.z, w.x - lp.x) + Math.PI / 2 : 0;
          this.paws.push({ x: w.x + Math.cos(a) * 8 * side, z: w.z + Math.sin(a) * 8 * side, a, t });
          this.lastPaw.set(w.id, { x: w.x, z: w.z, side });
          if (this.paws.length > 400) this.paws.shift();
        }
        continue;
      }
      const lan = w.lantern && !w.ghost;
      if (lan && BEHIND[w.dir]) this.drawLantern(w, t);
      if (w.ghost) { ctx.save(); ctx.translate(0, -14 + Math.sin(t * 2 + w.x) * 5); this.drawSprite(w, 0.42); ctx.restore(); }
      else this.drawSprite(w);
      if (lan && !BEHIND[w.dir]) this.drawLantern(w, t);
    }
    const me = v.walkers.find((w) => w.id === v.myId);
    if (me && !me.ghost && !this.wolfFx.get(me.id)?.on) this.drawSprite(me, 0.3);

    // éclats de papier (transformation)
    for (const p of this.parts) {
      p.t += dt; p.x += p.vx * dt; p.z += p.vz * dt; p.vz += 420 * dt; p.vx *= 0.98; p.r += p.vr * dt;
      ctx.save(); ctx.translate(p.x, p.z); ctx.rotate(p.r); ctx.globalAlpha = clamp01(1 - p.t / p.life);
      ctx.fillStyle = p.c; ctx.beginPath(); ctx.moveTo(-p.s, -p.s * 0.6); ctx.lineTo(p.s, -p.s * 0.2); ctx.lineTo(-p.s * 0.2, p.s * 0.8); ctx.fill();
      ctx.restore();
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    ctx.globalAlpha = 1;
    // onde de choc (bousculade) : un anneau qui s'élargit au sol et un « POUF ! »
    if (this.shocks?.length) {
      for (const k of this.shocks) {
        k.t += dt;
        const e = clamp01(k.t / 0.45), a = 1 - e;
        ctx.strokeStyle = `rgba(255, 246, 228, ${0.9 * a})`; ctx.lineWidth = 7 * a + 2;
        ctx.beginPath(); ctx.ellipse(k.x, k.z - 4, 20 + 70 * e, 8 + 26 * e, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(23, 27, 56, ${0.5 * a})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(k.x, k.z - 4, 14 + 60 * e, 6 + 22 * e, 0, 0, Math.PI * 2); ctx.stroke();
        if (k.t < 0.8) {
          const sc = 1 + Math.sin(Math.min(1, k.t / 0.18) * Math.PI / 2) * 0.25 - Math.max(0, k.t - 0.5);
          ctx.save(); ctx.translate(k.x, k.z - 150 - k.t * 30); ctx.rotate(-0.12); ctx.scale(sc, sc);
          ctx.globalAlpha = clamp01((0.8 - k.t) / 0.25);
          ctx.font = '700 30px "Luckiest Guy", Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
          ctx.lineWidth = 6; ctx.strokeStyle = '#171b38'; ctx.strokeText('POUF !', 0, 0);
          ctx.fillStyle = '#ffbf62'; ctx.fillText('POUF !', 0, 0);
          ctx.restore(); ctx.globalAlpha = 1;
        }
      }
      this.shocks = this.shocks.filter((k) => k.t < 0.8);
    }

    // ---------- teinte de l'heure (multipliée)
    const g = A.grade;
    if (g[0] + g[1] + g[2] < 762) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${g[0] | 0}, ${g[1] | 0}, ${g[2] | 0})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }

    // ---------- sources de lumière
    const lights = [];   // [x, z, rayon, type]
    for (const w of v.walkers) {
      if (!(w.lantern && w.lanternLit && !w.ghost) || this.wolfFx.get(w.id)?.on) continue;
      const [lx] = this.handPos(w);
      lights.push([lx, w.z - 8, w.id === v.myId ? v.lightR : 150, 'lan']);
    }
    if (n > 0.3) for (const s of vis) {
      const op = s.door ? this.doorOpen(s.id, t) : 0;
      if (op > 0.05) lights.push([s.x + (s.flip ? -1 : 1) * (-s.w / 2 + (s.door.x + s.door.w / 2) * s.s), s.z + 20, 120 * op, 'porte']);
    }
    const panes = [];
    if (n > 0.02) for (const s of vis) {
      if (!s.wins.length || unlit(s)) continue;
      for (const [wx, wy, ww, wh] of s.wins) {
        let x0 = -s.w / 2 + wx * s.s, x1 = x0 + ww * s.s;
        if (s.flip) [x0, x1] = [-x1, -x0];
        panes.push({ s, x0: s.x + x0, x1: s.x + x1, yb: s.z - s.foot + (wy + wh) * s.s, z: s.z });
      }
    }
    const dk = A.dark * (v.meDead ? 0.6 : 1);
    const low = this.low;
    const hs = 0.5 * scale;

    // ---------- calque d'ombre, en demi-résolution : obscurité trouée par les lumières + vignette
    {
      const d = this.dctx, DW = this.dark.width, DH = this.dark.height;
      d.setTransform(1, 0, 0, 1, 0, 0);
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, DW, DH);
      if (dk > 0.01) {
        d.fillStyle = `rgba(20, 16, 54, ${dk})`;
        d.fillRect(0, 0, DW, DH);
        d.globalCompositeOperation = 'destination-out';
        d.setTransform(hs, 0, 0, hs, -ox * hs, -oy * hs);
        if (A.moon > 0.01) {   // la lune, fixe au nord, éclaire davantage le haut du village
          const mg = d.createRadialGradient(MOON.x, MOON.z, 0, MOON.x, MOON.z, 2600);
          mg.addColorStop(0, `rgba(0,0,0,${0.5 * A.moon})`); mg.addColorStop(0.55, `rgba(0,0,0,${0.22 * A.moon})`); mg.addColorStop(1, 'rgba(0,0,0,0)');
          d.fillStyle = mg; d.fillRect(ox, oy, vw, vh);
        }
        for (const [lx, lz, r] of lights) {
          const f = 0.95 + Math.sin(t * 17 + lx) * 0.03;
          const gr = d.createRadialGradient(lx, lz, 0, lx, lz, r * f);
          gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.96)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
          d.fillStyle = gr;
          d.save(); d.translate(lx, lz); d.scale(1, 0.62); d.translate(-lx, -lz);
          d.beginPath(); d.arc(lx, lz, r * f, 0, Math.PI * 2); d.fill(); d.restore();
        }
        for (const p of panes) {   // trapèze de lumière devant la fenêtre
          const gr = d.createLinearGradient(0, p.z, 0, p.z + 90);
          gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
          d.fillStyle = gr;
          d.beginPath(); d.moveTo(p.x0 - 4, p.z - 4); d.lineTo(p.x1 + 4, p.z - 4); d.lineTo(p.x1 + 34, p.z + 90); d.lineTo(p.x0 - 34, p.z + 90); d.fill();
          const gw = d.createRadialGradient((p.x0 + p.x1) / 2, p.yb - 12, 0, (p.x0 + p.x1) / 2, p.yb - 12, 55);
          gw.addColorStop(0, 'rgba(0,0,0,0.7)'); gw.addColorStop(1, 'rgba(0,0,0,0)');
          d.fillStyle = gw; d.beginPath(); d.arc((p.x0 + p.x1) / 2, p.yb - 12, 55, 0, Math.PI * 2); d.fill();
        }
        d.globalCompositeOperation = 'source-over';
        d.setTransform(1, 0, 0, 1, 0, 0);
      }
      // vignette prune
      const vg = d.createRadialGradient(DW / 2, DH / 2, Math.min(DW, DH) * 0.35, DW / 2, DH / 2, Math.max(DW, DH) * 0.75);
      vg.addColorStop(0, 'rgba(82, 54, 109, 0)'); vg.addColorStop(1, `rgba(${n > 0.5 ? '23, 27, 56' : '82, 54, 109'}, ${0.22 + n * 0.2})`);
      d.fillStyle = vg; d.fillRect(0, 0, DW, DH);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.dark, 0, 0, W, H);
    }

    // ---------- calque de lueurs, en demi-résolution, ajouté d'un seul coup
    {
      const g2 = this.gctx, GW = this.glow.width, GH = this.glow.height;
      let used = false;
      g2.setTransform(1, 0, 0, 1, 0, 0);
      g2.globalCompositeOperation = 'source-over';
      g2.clearRect(0, 0, GW, GH);
      g2.globalCompositeOperation = 'lighter';
      g2.setTransform(hs, 0, 0, hs, -ox * hs, -oy * hs);
      if (n > 0.02) {
        for (const [lx, lz, r] of lights) {   // flaque de lanterne : cœur crème, disque ambré
          const f = 0.94 + Math.sin(t * 13 + lz) * 0.04;
          g2.save(); g2.translate(lx, lz); g2.scale(1, 0.58);
          let gr = g2.createRadialGradient(0, 0, 0, 0, 0, r * 0.85 * f);
          gr.addColorStop(0, `rgba(255, 191, 98, ${0.5 * n})`); gr.addColorStop(0.6, `rgba(220, 140, 70, ${0.22 * n})`); gr.addColorStop(1, 'rgba(211, 111, 55, 0)');
          g2.fillStyle = gr; g2.beginPath(); g2.arc(0, 0, r * 0.85 * f, 0, Math.PI * 2); g2.fill();
          gr = g2.createRadialGradient(0, 0, 0, 0, 0, r * 0.26);
          gr.addColorStop(0, `rgba(250, 232, 196, ${0.45 * n})`); gr.addColorStop(1, 'rgba(250, 232, 196, 0)');
          g2.fillStyle = gr; g2.beginPath(); g2.arc(0, 0, r * 0.26, 0, Math.PI * 2); g2.fill();
          g2.restore(); used = true;
        }
        for (const p of panes) {
          const gr = g2.createLinearGradient(0, p.z, 0, p.z + 88);
          gr.addColorStop(0, `rgba(255, 170, 90, ${0.36 * n})`); gr.addColorStop(1, 'rgba(255, 150, 70, 0)');
          g2.fillStyle = gr;
          g2.beginPath(); g2.moveTo(p.x0, p.z - 2); g2.lineTo(p.x1, p.z - 2); g2.lineTo(p.x1 + 30, p.z + 88); g2.lineTo(p.x0 - 30, p.z + 88); g2.fill();
          used = true;
        }
      }
      // la lune reste dans le ciel, au nord : on n'en voit que la lueur, plus forte quand on s'en approche
      if (A.moon > 0.01) {
        for (const [rr, c, a] of [[2200, '161, 135, 181', 0.2], [1100, '210, 196, 236', 0.16], [520, '250, 232, 196', 0.2]]) {
          const gr = g2.createRadialGradient(MOON.x, MOON.z, 0, MOON.x, MOON.z, rr);
          gr.addColorStop(0, `rgba(${c}, ${a * A.moon})`); gr.addColorStop(1, `rgba(${c}, 0)`);
          g2.fillStyle = gr; g2.fillRect(ox, oy, vw, vh);
        }
        if (!low) for (let i = 0; i < 3; i++) {   // rais de lune
          const ang = Math.PI / 2 + (i - 1) * 0.16 + Math.sin(t * 0.1 + i * 1.3) * 0.025;
          const len = 2900, wd = 0.022 + (i % 2) * 0.016;
          const gr = g2.createLinearGradient(MOON.x, MOON.z, MOON.x + Math.cos(ang) * len, MOON.z + Math.sin(ang) * len);
          gr.addColorStop(0, `rgba(225, 214, 248, ${0.08 * A.moon})`); gr.addColorStop(1, 'rgba(225, 214, 248, 0)');
          g2.fillStyle = gr; g2.beginPath(); g2.moveTo(MOON.x, MOON.z);
          g2.lineTo(MOON.x + Math.cos(ang - wd) * len, MOON.z + Math.sin(ang - wd) * len); g2.lineTo(MOON.x + Math.cos(ang + wd) * len, MOON.z + Math.sin(ang + wd) * len); g2.fill();
        }
        used = true;
      }
      // soleil : ancré dans le ciel, il passe de l'est à l'ouest au fil de la journée
      const sunX = MAP.w + 500 - A.sunP * (MAP.w + 1000), sunZ = -700;
      if (A.rays > 0.02 && !low) {
        for (let i = 0; i < 6; i++) {
          const ang = Math.atan2(PLACE_Z - sunZ, MAP.w / 2 - sunX) + (i - 2.5) * 0.09 + Math.sin(t * 0.15 + i * 1.7) * 0.02;
          const len = 3600, wdt = 0.02 + (i % 3) * 0.012;
          const gr = g2.createLinearGradient(sunX, sunZ, sunX + Math.cos(ang) * len, sunZ + Math.sin(ang) * len);
          const a = A.rays * (0.06 + (i % 2) * 0.035);
          gr.addColorStop(0, `rgba(255, 226, 170, ${a})`); gr.addColorStop(1, 'rgba(255, 226, 170, 0)');
          g2.fillStyle = gr; g2.beginPath(); g2.moveTo(sunX, sunZ);
          g2.lineTo(sunX + Math.cos(ang - wdt) * len, sunZ + Math.sin(ang - wdt) * len); g2.lineTo(sunX + Math.cos(ang + wdt) * len, sunZ + Math.sin(ang + wdt) * len); g2.fill();
        }
        used = true;
      }
      if (A.hA > 0.01) {   // lueur d'horizon (aube, heure dorée, coucher)
        const hz = A.horizon;
        const gr = g2.createRadialGradient(sunX, sunZ, 0, sunX, sunZ, 2600);
        gr.addColorStop(0, `rgba(${hz[0] | 0}, ${hz[1] | 0}, ${hz[2] | 0}, ${A.hA * 0.4})`); gr.addColorStop(1, `rgba(${hz[0] | 0}, ${hz[1] | 0}, ${hz[2] | 0}, 0)`);
        g2.fillStyle = gr; g2.fillRect(ox, oy, vw, vh);
        used = true;
      }
      g2.setTransform(1, 0, 0, 1, 0, 0);
      if (A.motes > 0.02 && !low) {  // poussières dorées dans la lumière
        for (const m of this.motes) {
          const x = ((m.x * GW + t * 4.5 * m.s + Math.sin(t * 0.7 + m.p) * 10) % GW + GW) % GW;
          const y = ((m.y * GH - t * 3 * m.s) % GH + GH) % GH;
          g2.fillStyle = `rgba(255, 236, 190, ${A.motes * 0.4 * (0.5 + 0.5 * Math.sin(t * 1.3 + m.p))})`;
          g2.beginPath(); g2.arc(x, y, Math.max(0.8, 0.7 * m.s * this.dpr), 0, Math.PI * 2); g2.fill();
        }
        used = true;
      }
      if (A.mist > 0.02 && !low) {   // brume du petit matin
        for (let i = 0; i < 6; i++) {
          const x = ((i * 0.21 + t * 0.008 * (1 + i % 3)) % 1.3 - 0.15) * GW;
          const y = GH * (0.35 + (i % 4) * 0.17);
          const r = GW * (0.22 + (i % 3) * 0.06);
          const gr = g2.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, `rgba(240, 226, 236, ${A.mist * 0.15})`); gr.addColorStop(1, 'rgba(240, 226, 236, 0)');
          g2.fillStyle = gr; g2.save(); g2.translate(x, y); g2.scale(1, 0.35); g2.translate(-x, -y);
          g2.beginPath(); g2.arc(x, y, r, 0, Math.PI * 2); g2.fill(); g2.restore();
        }
        used = true;
      }
      if (used) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(this.glow, 0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // ---------- petites lueurs nettes (pleine résolution)
    world();
    ctx.globalCompositeOperation = 'lighter';
    if (n > 0.02) {
      for (const w of v.walkers) {   // flamme de la lanterne
        if (!(w.lantern && w.lanternLit && !w.ghost) || this.wolfFx.get(w.id)?.on) continue;
        const [hx, hz] = this.handPos(w);
        const gr = ctx.createRadialGradient(hx, hz + 15, 0, hx, hz + 15, 16);
        gr.addColorStop(0, `rgba(255, 230, 170, ${0.8 * n})`); gr.addColorStop(1, 'rgba(255, 191, 98, 0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(hx, hz + 15, 16, 0, Math.PI * 2); ctx.fill();
      }
      for (const s of vis) {   // vitres allumées
        if (!s.im.glass || unlit(s)) continue;
        ctx.save(); ctx.translate(s.x, s.z); if (s.flip) ctx.scale(-1, 1);
        ctx.globalAlpha = n * (0.75 + Math.sin(t * 3 + s.x) * 0.08);
        ctx.drawImage(s.im.glass, -s.w / 2, -s.foot, s.w, s.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (A.moon > 0.05) {   // reflets de lune sur la rivière
        for (let z = Math.floor(oy / 70) * 70; z < oy + vh; z += 70) {
          const rx = riverAt(z);
          if (rx < ox - 60 || rx > ox + vw + 60) continue;
          for (let k = 0; k < 2; k++) {
            const ph = t * 1.3 + z * 0.37 + k * 2.6;
            const a = Math.max(0, Math.sin(ph)) ** 2 * 0.42 * A.moon;
            if (a < 0.03) continue;
            ctx.fillStyle = `rgba(250, 232, 196, ${a})`;
            ctx.beginPath(); ctx.ellipse(rx + Math.sin(z * 0.7 + k * 3) * 34, z + k * 31, 9 + Math.sin(ph * 0.5) * 4, 1.8, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
    // loup : liseré lavande (et jade juste après la transformation), éclair, yeux qui brillent
    for (const e of eyes) {
      const r0 = e.rim, tint = this.tinted(r0.img);
      ctx.save(); ctx.translate(r0.x, r0.z); ctx.scale(r0.sx, r0.sy);
      ctx.globalAlpha = 0.22 + Math.max(0, 1 - r0.age / 1.2) * 0.6;
      ctx.drawImage(r0.age < 1.2 ? tint.jade : tint.lav, -r0.SZ / 2, -r0.SZ * 0.98, r0.SZ, r0.SZ);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.flashes = (this.flashes || []).filter((f) => t - f.t < 0.9);
    for (const f of this.flashes) {
      const k = (t - f.t) / 0.9, R = 40 + k * 260;
      const gr = ctx.createRadialGradient(f.x, f.z - 70, R * 0.3, f.x, f.z - 70, R);
      gr.addColorStop(0, `rgba(134, 218, 176, ${0.55 * (1 - k)})`); gr.addColorStop(1, 'rgba(134, 218, 176, 0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.z - 70, R, 0, Math.PI * 2); ctx.fill();
    }
    for (const e of eyes) {
      if (e.ex === null) continue;
      const gr = ctx.createRadialGradient(e.ex, e.ez, 0, e.ex, e.ez, 16);
      gr.addColorStop(0, 'rgba(255, 220, 120, 0.95)'); gr.addColorStop(1, 'rgba(255, 191, 98, 0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(e.ex, e.ez, 16, 0, Math.PI * 2); ctx.fill();
    }
    if (A.fireflies > 0.02 && !low) {   // lucioles, semées dans le monde par carrés de 900 px
      const T = 900;
      for (let gx = Math.floor(ox / T) * T; gx < ox + vw; gx += T) for (let gz = Math.floor(oy / T) * T; gz < oy + vh; gz += T) {
        for (const f of this.flies) {
          const x = gx + f.x * T + Math.sin(t * 0.4 * f.s + f.p) * 50, z = gz + f.y * T + Math.cos(t * 0.5 * f.s + f.p * 2) * 35;
          if (x < ox - 10 || x > ox + vw + 10 || z < oy - 10 || z > oy + vh + 10) continue;
          const a = A.fireflies * (0.5 + 0.5 * Math.sin(t * 3 * f.s + f.p)) * 0.85;
          const gr = ctx.createRadialGradient(x, z, 0, x, z, 9);
          gr.addColorStop(0, `rgba(255, 236, 150, ${a})`); gr.addColorStop(1, 'rgba(220, 230, 120, 0)');
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, z, 9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // ---------- noms
    world();
    ctx.font = '600 15px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    if (v.npc) {
      const tw = ctx.measureText('Le colporteur').width + 16, y = NPC.ped.z - 150;
      ctx.fillStyle = '#d9a3b0'; ctx.beginPath(); ctx.roundRect(NPC.ped.x - tw / 2, y - 15, tw, 21, 10); ctx.fill();
      ctx.fillStyle = '#171b38'; ctx.fillText('Le colporteur', NPC.ped.x, y);
    }
    for (const w of v.walkers) {
      const lv = v.speaking ? v.speaking.get(w.id) || 0 : 0;
      if (!w.label && lv < 0.02) continue;
      if (w.id !== v.myId && this.hidden(w)) continue;
      const wolf = this.wolfFx.get(w.id)?.on;
      const y = w.z - (wolf ? 200 : PIVOT_Y * K) - 8 + (w.ghost ? -14 : 0);
      const tw = w.label ? ctx.measureText(w.label).width + 16 : 0;
      if (w.label) {
        ctx.fillStyle = w.id === v.myId ? '#ffbf62' : (w.labelColor || 'rgba(250, 232, 196, 0.94)');
        ctx.beginPath(); ctx.roundRect(w.x - tw / 2, y - 15, tw, 21, 10); ctx.fill();
        ctx.fillStyle = '#171b38'; ctx.fillText(w.label, w.x, y);
      }
      if (lv >= 0.02) this.drawVoice(ctx, w.label ? w.x + tw / 2 + 4 : w.x - 9, y - 5, Math.min(1, lv * 6), v.t);
    }

    // ---------- bulles de discussion (6 s)
    if (v.bubbles) {
      ctx.font = '500 15px Fredoka, sans-serif';
      const talkers = v.npc ? [...v.walkers, { id: 'colporteur', x: NPC.ped.x, z: NPC.ped.z + 10 }] : v.walkers;
      for (const w of talkers) {
        const b = v.bubbles.get(w.id);
        if (!b) continue;
        const age = (performance.now() - b.t) / 1000, life = b.dur || 6;
        if (age > life) { v.bubbles.delete(w.id); continue; }
        if (w.id !== v.myId && this.hidden(w)) continue;
        const words = b.text.split(' '); const lines = []; let cur = '';
        for (const wd of words) { const tr = cur ? cur + ' ' + wd : wd; if (ctx.measureText(tr).width > 200 && cur) { lines.push(cur); cur = wd; } else cur = tr; }
        lines.push(cur);
        const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 20, bh = lines.length * 18 + 10;
        const wolf = this.wolfFx.get(w.id)?.on;
        const by = w.z - (wolf ? 200 : PIVOT_Y * K) - 30 - bh;
        ctx.globalAlpha = Math.min(1, (life - age) * 2);
        ctx.fillStyle = 'rgba(255, 246, 228, 0.96)'; ctx.strokeStyle = '#171b38'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(w.x - bw / 2, by, bw, bh, 10); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w.x - 7, by + bh - 1); ctx.lineTo(w.x, by + bh + 8); ctx.lineTo(w.x + 7, by + bh - 1); ctx.fill();
        ctx.fillStyle = '#171b38';
        lines.forEach((l, i) => ctx.fillText(l, w.x, by + 19 + i * 18));
        ctx.globalAlpha = 1;
      }
    }

    // ---------- postes de l'épreuve du colporteur
    if (v.stations) {
      this.objImg = this.objImg || {};
      for (const st of v.stations) {
        if (!inView(st.x - 40, st.z - 200, st.x + 40, st.z + 20)) continue;
        let im = this.objImg[st.obj];
        if (!im) { im = this.objImg[st.obj] = new Image(); im.src = BASE + `assets/ui/obj-${st.obj}.webp`; }
        const y = st.z - 150 + Math.sin(t * 2.2 + st.x) * 6;
        ctx.fillStyle = st.state === 'done' ? '#cdeccf' : st.state === 'broken' ? '#f3c3c8' : '#fff6e4';
        ctx.strokeStyle = '#171b38'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(st.x, y, 27, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(st.x - 8, y + 24); ctx.lineTo(st.x, y + 38); ctx.lineTo(st.x + 8, y + 24); ctx.fill();
        if (im.complete && im.naturalWidth) { ctx.globalAlpha = st.state === 'broken' ? 0.5 : 1; ctx.drawImage(im, st.x - 21, y - 21, 42, 42); ctx.globalAlpha = 1; }
        if (st.state === 'done') { ctx.strokeStyle = '#2e7d4a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(st.x + 8, y + 10); ctx.lineTo(st.x + 15, y + 18); ctx.lineTo(st.x + 28, y + 2); ctx.stroke(); }
      }
    }

    // ---------- flèche vers le poste du colporteur le plus proche (hors de l'écran)
    if (v.guideTo && !v.compass) {
      const g = v.guideTo;
      this.objImg = this.objImg || {};
      let im = this.objImg[g.obj];
      if (!im) { im = this.objImg[g.obj] = new Image(); im.src = BASE + `assets/ui/obj-${g.obj}.webp`; }
      const [sx, sy] = toScreen(g.x, g.z - 60);
      const m = 46 * this.dpr;
      if (im && (sx < m || sy < m || sx > W - m || sy > H - m)) {
        const cx = W / 2, cy = H / 2, ang = Math.atan2(sy - cy, sx - cx);
        const k = Math.min((W / 2 - m) / Math.abs(Math.cos(ang) || 1e-3), (H / 2 - m) / Math.abs(Math.sin(ang) || 1e-3));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.save(); ctx.translate(cx + Math.cos(ang) * k, cy + Math.sin(ang) * k);
        ctx.globalAlpha = 0.9 + Math.sin(t * 4) * 0.1;
        ctx.rotate(ang);
        ctx.fillStyle = '#5fc48f';
        ctx.beginPath(); ctx.moveTo(32 * this.dpr, 0); ctx.lineTo(16 * this.dpr, -10 * this.dpr); ctx.lineTo(16 * this.dpr, 10 * this.dpr); ctx.fill();
        ctx.rotate(-ang);
        const r = 22 * this.dpr;
        ctx.fillStyle = '#e4f6e9'; ctx.strokeStyle = '#2e7d4a'; ctx.lineWidth = 3 * this.dpr;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (im.complete && im.naturalWidth) ctx.drawImage(im, -r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }

    // ---------- boussole vers sa maison
    if (v.compass && v.homeIdx !== undefined && this.icoDoor) {
      const h = HOUSES[v.homeIdx].door;
      const [sx, sy] = toScreen(h.x, h.z);
      const m = 46 * this.dpr;
      if (sx < m || sy < m || sx > W - m || sy > H - m) {
        const cx = W / 2, cy = H / 2, ang = Math.atan2(sy - cy, sx - cx);
        const k = Math.min((W / 2 - m) / Math.abs(Math.cos(ang) || 1e-3), (H / 2 - m) / Math.abs(Math.sin(ang) || 1e-3));
        const px = cx + Math.cos(ang) * k, py = cy + Math.sin(ang) * k;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.save(); ctx.translate(px, py);
        ctx.globalAlpha = 0.9 + Math.sin(t * 4) * 0.1;
        ctx.rotate(ang);
        ctx.fillStyle = '#ffbf62';
        ctx.beginPath(); ctx.moveTo(30 * this.dpr, 0); ctx.lineTo(16 * this.dpr, -9 * this.dpr); ctx.lineTo(16 * this.dpr, 9 * this.dpr); ctx.fill();
        ctx.rotate(-ang);
        const r = 21 * this.dpr;
        ctx.fillStyle = '#fae8c4'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        ctx.drawImage(this.icoDoor, -r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }
  }

  // Met à jour l'état « loup » d'un joueur ; renvoie true au moment où il se transforme.
  setWolf(id, on, x, z, dir, t) {
    let f = this.wolfFx.get(id);
    if (!f) { f = { on: false, t: 0, face: 1 }; this.wolfFx.set(id, f); }
    if (dir >= 1 && dir <= 3) f.face = 1; else if (dir >= 5 && dir <= 7) f.face = -1;
    if (on !== f.on) {
      f.on = on; f.t = t;
      this.burst(x, z, on ? 38 : 22, on ? ['#52366d', '#893748', '#a187b5', '#86dab0', '#ffbf62'] : ['#fae8c4', '#a187b5', '#dc9b46']);
      if (on) (this.flashes = this.flashes || []).push({ x, z, t });
      return on;
    }
    return false;
  }

  tinted(img) {
    this.tints = this.tints || new Map();
    let o = this.tints.get(img);
    if (!o) {
      const mk = (col) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; };
      o = { lav: mk('#6f5a9a'), jade: mk('#86dab0') };
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(39, 43, 99, 0.72)'; x.fillRect(0, 0, c.width, c.height);
      o.night = c;
      this.tints.set(img, o);
    }
    return o;
  }

  hidden(w) {
    for (const s of this.statics) {
      if (!s.tall || s.base <= w.z) continue;
      const x0 = s.x - s.w * 0.36, x1 = s.x + s.w * 0.36, y0 = s.z - s.foot + s.h * 0.08, y1 = s.base;
      if (w.x > x0 && w.x < x1 && w.z - 60 > y0 && w.z - 60 < y1) return true;
    }
    return false;
  }
}

function riverAt(z) {
  const P = CARTE.river.pts;
  const i = Math.max(0, Math.min(P.length - 2, Math.floor((z - P[0][1]) / 40)));
  const [x0, z0] = P[i], [x1, z1] = P[i + 1];
  return x0 + (x1 - x0) * ((z - z0) / (z1 - z0));
}
