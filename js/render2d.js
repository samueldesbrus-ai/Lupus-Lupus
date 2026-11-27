// Affichage 2D du village : décor dessiné, éléments découpés triés par profondeur,
// villageois en planches 8 directions, lanterne tenue à la main, nuit percée par les lanternes.
import { MAP, HOUSES } from './world2d.js';

const BASE = document.documentElement.dataset.base || '';
const CELL = 192, PIVOT_X = 96, PIVOT_Y = 171;   // planches réduites à 192 px
const K = 0.74;                                   // taille des personnages dans le décor
const S = (CELL / 256) * K;                       // passage des mesures des planches (256 px) au décor
const ANIMS = { repos: { cols: 4, dur: [520, 120, 520, 110] }, marche: { cols: 8, dur: [95, 95, 95, 95, 95, 95, 95, 95] } };

// Main qui tient la lanterne, par direction (mesures des planches : épaule en x, main à y = 147)
const HAND_X = [15.8, 16, 5, 13.7, 15.4, -13, -4.3, -15.9];
const HAND_Y = 228 - 147;
const BEHIND = [false, false, false, true, true, true, false, false]; // de dos, la lanterne passe derrière le corps

const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = BASE + src; });

export class Renderer2D {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.dark = document.createElement('canvas');
    this.dctx = this.dark.getContext('2d');
    this.anim = new Map();
    this.camX = MAP.w / 2; this.camY = MAP.h / 2; this.zoom = 0;
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  async load() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const decor = await (await fetch(BASE + 'assets/village/decor.json')).json();
      this.villagers = await (await fetch(BASE + 'assets/sprites/villagers.json')).json();
      [this.bgDay, this.bgNight] = await Promise.all([load('assets/village/fond-jour.webp'), load('assets/village/fond-nuit.webp')]);
      this.occluders = await Promise.all(decor.occluders.map(async (o) => ({
        ...o, day: await load(`assets/village/${o.name}-jour.webp`), night: await load(`assets/village/${o.name}-nuit.webp`),
      })));
      this.sheets = {};
      await Promise.all(this.villagers.map(async (v) => {
        this.sheets[v.id] = { repos: await load(`assets/sprites/${v.id}/repos.webp`), marche: await load(`assets/sprites/${v.id}/marche.webp`) };
      }));
    })();
    return this.ready;
  }

  skinId(i) { return this.villagers[(i || 0) % this.villagers.length].id; }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
    this.dark.width = this.cv.width; this.dark.height = this.cv.height;
    this.dpr = dpr;
  }

  // Animation d'un personnage (repos / marche), avancée à chaque image.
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

  lightPos(w) { const [hx, hz] = this.handPos(w); return [hx, hz + 12]; }

  drawSprite(w, alpha = 1) {
    const a = this.anim.get(w.id) || { anim: 'repos', frame: 0 };
    const img = this.sheets[w.skin][a.anim];
    const size = CELL * K;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, a.frame * CELL, w.dir * CELL, CELL, CELL, w.x - PIVOT_X * K, w.z - PIVOT_Y * K, size, size);
    ctx.globalAlpha = 1;
  }

  drawLantern(w, t) {
    const [hx, hz] = this.handPos(w);
    const a = this.anim.get(w.id);
    const sw = Math.sin(t * (a && a.anim === 'marche' ? 9 : 2)) * (a && a.anim === 'marche' ? 0.22 : 0.05);
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(hx, hz);
    ctx.rotate(sw);
    ctx.strokeStyle = '#3e3229'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 3); ctx.stroke();               // anse dans la main
    ctx.beginPath(); ctx.arc(0, 5, 3.2, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#5a4a3a';
    ctx.beginPath(); ctx.moveTo(-6, 5); ctx.lineTo(6, 5); ctx.lineTo(4, 8); ctx.lineTo(-4, 8); ctx.fill(); // chapeau
    ctx.beginPath(); ctx.roundRect(-5.5, 8, 11, 14, 3); ctx.fill();
    ctx.fillStyle = w.lanternLit ? '#ffd37a' : '#6b5b4b';
    ctx.beginPath(); ctx.roundRect(-3.5, 10, 7, 10, 2); ctx.fill();
    ctx.restore();
  }

  drawCorpse(b) {
    const ctx = this.ctx;
    const img = this.sheets[b.skin].repos;
    const size = CELL * K;
    ctx.save();
    ctx.translate(b.x, b.z);
    ctx.fillStyle = 'rgba(20, 12, 40, 0.3)';
    ctx.beginPath(); ctx.ellipse(0, 0, 52, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(-Math.PI / 2);
    ctx.filter = 'saturate(0.4) brightness(0.8)';
    ctx.drawImage(img, 0, 0, CELL, CELL, -PIVOT_X * K - 8, -PIVOT_Y * K + 12, size, size);
    ctx.filter = 'none';
    ctx.restore();
  }

  // view : { walkers, bodies, nightF, focus, pull, myId, lightR, litHouses:Set, labels:fn, t, dt }
  draw(v) {
    const { ctx, cv } = this;
    const fit = Math.max(cv.width / MAP.w, cv.height / MAP.h);
    const normal = (this.W < this.H ? Math.max(this.W / 520, this.H / 941) : Math.max(this.W / 1050, this.H / 620)) * this.dpr;
    const scale = normal + (fit - normal) * v.pull;
    const vw = cv.width / scale, vh = cv.height / scale;
    const fx = v.focus.x + (MAP.w / 2 - v.focus.x) * v.pull, fz = v.focus.z - 40 + (MAP.h / 2 - v.focus.z + 40) * v.pull;
    const tx = Math.max(vw / 2, Math.min(MAP.w - vw / 2, fx));
    const ty = Math.max(vh / 2, Math.min(MAP.h - vh / 2, fz));
    if (!this.zoom) { this.camX = tx; this.camY = ty; this.zoom = 1; }
    this.camX += (tx - this.camX) * Math.min(1, v.dt * 6);
    this.camY += (ty - this.camY) * Math.min(1, v.dt * 6);
    const ox = Math.max(0, Math.min(MAP.w - vw, this.camX - vw / 2)), oy = Math.max(0, Math.min(MAP.h - vh, this.camY - vh / 2));
    const world = () => ctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
    const n = v.nightF, t = v.t;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1b1440'; ctx.fillRect(0, 0, cv.width, cv.height);
    world();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.bgDay, 0, 0);
    if (n > 0.01) { ctx.globalAlpha = n; ctx.drawImage(this.bgNight, 0, 0); ctx.globalAlpha = 1; }

    for (const b of v.bodies) this.drawCorpse(b);

    const night = n > 0.5;
    const items = [
      ...this.occluders.map((o) => ({ y: o.base, draw: () => {
        ctx.drawImage(o.day, o.x, o.y);
        if (n > 0.01) { ctx.globalAlpha = n; ctx.drawImage(o.night, o.x, o.y); ctx.globalAlpha = 1; }
      } })),
      ...v.walkers.map((w) => ({ y: w.z, draw: () => {
        if (!w.ghost) {
          ctx.fillStyle = 'rgba(20, 12, 40, 0.28)';
          ctx.beginPath(); ctx.ellipse(w.x, w.z, 24, 9, 0, 0, Math.PI * 2); ctx.fill();
          if (!night && w.color) {
            ctx.strokeStyle = w.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.8;
            ctx.beginPath(); ctx.ellipse(w.x, w.z, 30, 11, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
          }
        }
        const lan = night && w.lantern && !w.ghost;
        if (lan && BEHIND[w.dir]) this.drawLantern(w, t);
        if (w.ghost) { ctx.save(); ctx.translate(0, -14 + Math.sin(t * 2 + w.x) * 5); this.drawSprite(w, 0.42); ctx.restore(); }
        else this.drawSprite(w);
        if (lan && !BEHIND[w.dir]) this.drawLantern(w, t);
      } })),
    ].sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    const me = v.walkers.find((w) => w.id === v.myId);
    if (me && !me.ghost) this.drawSprite(me, 0.32); // sa silhouette à travers les obstacles

    // nuit
    if (n > 0.01) {
      const lights = [];
      for (const w of v.walkers) if (w.lantern && w.lanternLit && !w.ghost) { const [lx, lz] = this.lightPos(w); lights.push([lx, lz + 20, w.id === v.myId ? v.lightR : 125]); }
      HOUSES.forEach((h, i) => { if (v.litHouses.has(i) || i === 1) lights.push([h.win[0], h.win[1] + 20, 75]); });
      const d = this.dctx;
      d.setTransform(1, 0, 0, 1, 0, 0);
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, this.dark.width, this.dark.height);
      d.fillStyle = `rgba(22, 10, 52, ${(v.meDead ? 0.45 : 0.76) * n})`;
      d.fillRect(0, 0, this.dark.width, this.dark.height);
      d.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
      d.globalCompositeOperation = 'destination-out';
      for (const [lx, lz, r] of lights) {
        const f = 0.93 + Math.sin(t * 17 + lx) * 0.04;
        const g = d.createRadialGradient(lx, lz, 0, lx, lz, r * f);
        g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = g;
        d.beginPath(); d.ellipse(lx, lz, r * f, r * f * 0.72, 0, 0, Math.PI * 2); d.fill();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.dark, 0, 0);
      world();
      ctx.globalCompositeOperation = 'lighter';
      for (const [lx, lz, r] of lights) {
        const g = ctx.createRadialGradient(lx, lz, 0, lx, lz, r * 0.7);
        g.addColorStop(0, `rgba(255, 170, 70, ${0.32 * n})`); g.addColorStop(1, 'rgba(255, 140, 40, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(lx, lz, r * 0.7, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (n < 0.99) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const g = ctx.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.3, cv.width / 2, cv.height / 2, cv.width * 0.75);
      g.addColorStop(0, 'rgba(255, 190, 110, 0)'); g.addColorStop(1, `rgba(160, 60, 80, ${0.28 * (1 - n)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    }

    // noms
    world();
    ctx.font = '600 15px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    for (const w of v.walkers) {
      if (!w.label) continue;
      if (w.id !== v.myId && this.hidden(w)) continue;
      const y = w.z - PIVOT_Y * K - 8 + (w.ghost ? -14 : 0);
      const tw = ctx.measureText(w.label).width + 16;
      ctx.fillStyle = w.id === v.myId ? '#f4c979' : (w.labelColor || 'rgba(255, 248, 234, 0.92)');
      ctx.beginPath(); ctx.roundRect(w.x - tw / 2, y - 15, tw, 21, 10); ctx.fill();
      ctx.fillStyle = '#3b2f3a'; ctx.fillText(w.label, w.x, y);
    }
  }

  hidden(w) {
    return this.occluders.some((o) => o.base > w.z && o.base < 900 && w.x > o.x + 10 && w.x < o.x + o.w - 10 && w.z - 50 > o.y && w.z - 50 < o.y + o.h);
  }
}
