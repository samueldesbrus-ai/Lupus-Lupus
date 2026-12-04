// Mala Luna — essai 2D : décor dessiné, personnages en planches 8 directions,
// tri par profondeur (on passe derrière les maisons), nuit percée par les lanternes.
import { dirFrom } from './world2d.js?v=20261204142616';

const BASE = document.documentElement.dataset.base || '';
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const $ = (s) => document.querySelector(s);

// ---------- Réglages ----------
const CELL = 192, PIVOT_X = 96, PIVOT_Y = 171; // planches réduites à 192 px
const K = 0.74;                                  // taille des personnages dans le décor
const SPEED = 230;                               // pixels du décor par seconde
const ANIMS = { repos: { cols: 4, dur: [520, 120, 520, 110] }, marche: { cols: 8, dur: [95, 95, 95, 95, 95, 95, 95, 95] } };
const BOUNDS = { x0: 30, x1: 1640, y0: 125, y1: 812 };
const HOUSES = [
  { name: 'maison-hg', rect: [284, 232, 566, 300], door: [478, 306], win: [366, 232] },
  { name: 'maison-hd', rect: [1128, 234, 1416, 302], door: [1320, 308], win: [1208, 232] },
  { name: 'maison-bg', rect: [95, 724, 392, 794], door: [300, 800], win: [180, 720] },
  { name: 'maison-bd', rect: [1288, 724, 1584, 794], door: [1490, 800], win: [1368, 720] },
];
const WELL = { x: 829, y: 522, rx: 104, ry: 38 };

// ---------- Chargement ----------
const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = BASE + src; });
const decor = await (await fetch(BASE + 'assets/village/decor.json')).json();
const villagers = await (await fetch(BASE + 'assets/sprites/villagers.json')).json();
const [bgDay, bgNight] = await Promise.all([load('assets/village/fond-jour.webp'), load('assets/village/fond-nuit.webp')]);
const occluders = await Promise.all(decor.occluders.map(async (o) => ({
  ...o, day: await load(`assets/village/${o.name}-jour.webp`), night: await load(`assets/village/${o.name}-nuit.webp`),
})));
const sheets = {};
await Promise.all(villagers.map(async (v) => {
  sheets[v.id] = { repos: await load(`assets/sprites/${v.id}/repos.webp`), marche: await load(`assets/sprites/${v.id}/marche.webp`) };
}));
$('#loading').remove();

// obstacles : maisons, puits, troncs des sapins
const blockers = [];
for (const h of HOUSES) blockers.push({ type: 'rect', r: h.rect });
for (const o of occluders) if (o.name.startsWith('vert') && o.base < 900 && o.h > 120) {
  blockers.push({ type: 'ell', x: o.x + o.w / 2, y: o.base - 12, rx: Math.min(34, o.w / 5), ry: 14 });
}
function blocked(x, y) {
  if (x < BOUNDS.x0 || x > BOUNDS.x1 || y < BOUNDS.y0 || y > BOUNDS.y1) return true;
  if (((x - WELL.x) / WELL.rx) ** 2 + ((y - WELL.y) / WELL.ry) ** 2 < 1) return true;
  for (const b of blockers) {
    if (b.type === 'rect') { const [x0, y0, x1, y1] = b.r; if (x > x0 && x < x1 && y > y0 && y < y1) return true; }
    else if (((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.ry) ** 2 < 1) return true;
  }
  return false;
}

// ---------- Personnages ----------
class Walker {
  constructor(id, name, x, y, house) {
    this.id = id; this.name = name; this.x = x; this.y = y; this.house = house;
    this.dir = 0; this.anim = 'repos'; this.frame = 0; this.t = 0; this.moving = false;
    this.lantern = true; this.inside = false;
  }
  move(dx, dy, dt) {
    const len = Math.hypot(dx, dy);
    this.moving = len > 0.05;
    if (!this.moving) return;
    const sp = SPEED * dt * Math.min(1, len) / len;
    const nx = this.x + dx * sp, ny = this.y + dy * sp;
    if (!blocked(nx, ny)) { this.x = nx; this.y = ny; }
    else if (!blocked(nx, this.y)) this.x = nx;
    else if (!blocked(this.x, ny)) this.y = ny;
    this.dir = dirFrom(dx, dy);
  }
  tick(dt) {
    const a = this.moving ? 'marche' : 'repos';
    if (a !== this.anim) { this.anim = a; this.frame = 0; this.t = 0; }
    const s = ANIMS[a];
    this.t += dt * 1000;
    while (this.t > s.dur[this.frame]) { this.t -= s.dur[this.frame]; this.frame = (this.frame + 1) % s.cols; }
  }
  draw(alpha = 1) {
    const img = sheets[this.id][this.anim];
    const w = CELL * K;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, this.frame * CELL, this.dir * CELL, CELL, CELL, this.x - PIVOT_X * K, this.y - PIVOT_Y * K, w, w);
    ctx.globalAlpha = 1;
  }
  shadow() {
    ctx.fillStyle = 'rgba(20, 12, 40, 0.28)';
    ctx.beginPath(); ctx.ellipse(this.x, this.y, 24, 9, 0, 0, Math.PI * 2); ctx.fill();
  }
  lanternPos() {
    const side = [26, 30, 32, 22, -22, -22, -32, -30][this.dir];
    return [this.x + side, this.y - 58];
  }
  drawLantern(t) {
    const [lx, ly] = this.lanternPos();
    const sw = Math.sin(t * (this.moving ? 9 : 2)) * (this.moving ? 0.25 : 0.06);
    ctx.save();
    ctx.translate(lx, ly); ctx.rotate(sw);
    ctx.strokeStyle = '#4e4038'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -2, 5, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#5a4a3a'; roundRect(-8, 2, 16, 20, 4); ctx.fill();
    ctx.fillStyle = '#ffd37a'; roundRect(-5, 5, 10, 14, 3); ctx.fill();
    ctx.restore();
  }
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

const who = $('#who');
who.innerHTML = villagers.map((v) => `<option value="${v.id}">${v.name}</option>`).join('');
who.value = villagers[0].id;
const me = new Walker(villagers[0].id, villagers[0].name, 470, 360, 0);
const bots = villagers.slice(1).map((v, i) => {
  let x, y;
  do { x = 120 + Math.random() * 1430; y = 330 + Math.random() * 450; } while (blocked(x, y));
  const b = new Walker(v.id, v.name, x, y, (i + 1) % 4);
  b.goal = null; b.wait = 0;
  return b;
});
who.onchange = () => {
  const v = villagers.find((x) => x.id === who.value);
  const other = bots.find((b) => b.id === v.id);
  if (other) { other.id = me.id; other.name = me.name; }
  me.id = v.id; me.name = v.name;
  who.blur();
};

function botThink(b, dt) {
  if (b.inside) { b.moving = false; if (!night && Math.random() < dt * 0.5) { b.inside = false; } return; }
  if (b.wait > 0) { b.wait -= dt; b.moving = false; return; }
  if (night && b.homebody) {
    const [dx0, dy0] = HOUSES[b.house].door;
    if (Math.hypot(b.x - dx0, b.y - dy0) < 30) { b.inside = true; return; }
    b.goal = [dx0, dy0];
  }
  if (!b.goal || Math.hypot(b.goal[0] - b.x, b.goal[1] - b.y) < 12 || b.stuck > 0.6) {
    b.stuck = 0;
    let gx, gy;
    do { gx = 80 + Math.random() * 1510; gy = 320 + Math.random() * 480; } while (blocked(gx, gy));
    b.goal = [gx, gy];
    if (Math.random() < 0.4) { b.wait = 0.6 + Math.random() * 2.5; return; }
  }
  const ox = b.x, oy = b.y;
  b.move(b.goal[0] - b.x, b.goal[1] - b.y, dt);
  if (Math.hypot(b.x - ox, b.y - oy) < SPEED * dt * 0.3) b.stuck = (b.stuck || 0) + dt;
}

// ---------- Jour / nuit ----------
let night = false, nightF = 0;
function setNight(v) {
  night = v;
  $('#btnNight').textContent = night ? 'Jour' : 'Nuit';
  for (const b of bots) b.homebody = night && Math.random() < 0.35;
}
$('#btnNight').onclick = (e) => { setNight(!night); e.target.blur(); };

// ---------- Commandes ----------
const keys = new Set();
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.target.tagName === 'SELECT') return;
  keys.add(k);
  if (k === 'e') toggleHouse();
  if (k === 'n') setNight(!night);
  if (k === 'l') me.lantern = !me.lantern;
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const nearDoor = () => { const [dx, dy] = HOUSES[me.house].door; return Math.hypot(me.x - dx, me.y - dy) < 48; };
function toggleHouse() {
  if (me.inside) { me.inside = false; const [dx, dy] = HOUSES[me.house].door; me.x = dx; me.y = dy + 14; }
  else if (nearDoor()) me.inside = true;
}
$('#act').onclick = toggleHouse;

// ---------- Commandes tactiles : joystick qui apparaît sous le doigt ----------
const stick = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
cv.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || stick.id !== null) return;
  document.body.classList.add('touch');
  stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; stick.dx = stick.dy = 0;
  const s = $('#stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.style.display = 'block';
  $('#knob').style.transform = '';
  $('#hint').style.display = 'none';
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.x0, dy = e.clientY - stick.y0;
  const d = Math.hypot(dx, dy), max = 50;
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  stick.dx = d > 8 ? dx / max : 0; stick.dy = d > 8 ? dy / max : 0;
  $('#knob').style.transform = `translate(${dx}px, ${dy}px)`;
});
const endStick = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.dx = stick.dy = 0; $('#stick').style.display = 'none'; };
cv.addEventListener('pointerup', endStick);
cv.addEventListener('pointercancel', endStick);
cv.style.touchAction = 'none';
$('#tEnter').onclick = toggleHouse;
$('#tLantern').onclick = () => { me.lantern = !me.lantern; };
$('#btnOut').onclick = toggleHouse;

// ---------- Rendu ----------
let W = 0, H = 0, scale = 1, camX = 0, camY = 0;
const dark = document.createElement('canvas');
const dctx = dark.getContext('2d');
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  dark.width = cv.width; dark.height = cv.height;
  scale = (W < H ? Math.max(W / 520, H / 941) : Math.max(W / 1050, H / 620)) * dpr;
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;

  // déplacement
  let dx = 0, dy = 0;
  if (!me.inside) {
    if (keys.has('z') || keys.has('w') || keys.has('arrowup')) dy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dy += 1;
    if (keys.has('q') || keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
    if (stick.id !== null) { dx += stick.dx; dy += stick.dy; }
  }
  me.move(dx, dy, dt);
  me.tick(dt);
  for (const b of bots) { botThink(b, dt); b.tick(dt); }
  nightF += ((night ? 1 : 0) - nightF) * Math.min(1, dt * 1.2);

  // caméra
  const vw = cv.width / scale, vh = cv.height / scale;
  const tx = Math.max(vw / 2, Math.min(decor.width - vw / 2, me.x));
  const ty = Math.max(vh / 2, Math.min(decor.height - vh / 2, me.y - 40));
  camX += (tx - camX) * Math.min(1, dt * 6) || tx;
  camY += (ty - camY) * Math.min(1, dt * 6) || ty;
  const ox = camX - vw / 2, oy = camY - vh / 2;

  ctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
  ctx.imageSmoothingQuality = 'high';
  // fond
  ctx.drawImage(bgDay, 0, 0);
  if (nightF > 0.01) { ctx.globalAlpha = nightF; ctx.drawImage(bgNight, 0, 0); ctx.globalAlpha = 1; }

  // éléments triés par profondeur
  const walkers = [me, ...bots].filter((w) => !w.inside);
  const items = [
    ...occluders.map((o) => ({ y: o.base, draw: () => {
      ctx.drawImage(o.day, o.x, o.y);
      if (nightF > 0.01) { ctx.globalAlpha = nightF; ctx.drawImage(o.night, o.x, o.y); ctx.globalAlpha = 1; }
    } })),
    ...walkers.map((w) => ({ y: w.y, draw: () => {
      w.shadow(); w.draw();
      if (nightF > 0.5 && w.lantern) w.drawLantern(t);
    } })),
  ].sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();
  // silhouette de son propre personnage à travers les obstacles
  if (!me.inside) me.draw(0.32);

  // nuit : voile violet percé par les lanternes et les fenêtres
  if (nightF > 0.01) {
    const lights = [];
    for (const w of walkers) if (w.lantern) { const [lx, ly] = w.lanternPos(); lights.push([lx, ly + 30, w === me ? 260 : 120]); }
    HOUSES.forEach((h, i) => {
      if ((me.inside && me.house === i) || bots.some((b) => b.inside && b.house === i) || i === 1) lights.push([h.win[0], h.win[1] + 20, 70]);
    });
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, dark.width, dark.height);
    dctx.fillStyle = `rgba(22, 10, 52, ${0.74 * nightF})`;
    dctx.fillRect(0, 0, dark.width, dark.height);
    dctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
    dctx.globalCompositeOperation = 'destination-out';
    for (const [lx, ly, r] of lights) {
      const f = 0.93 + Math.sin(t * 17 + lx) * 0.04;
      const g = dctx.createRadialGradient(lx, ly, 0, lx, ly, r * f);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = g;
      dctx.beginPath(); dctx.ellipse(lx, ly, r * f, r * f * 0.72, 0, 0, Math.PI * 2); dctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(dark, 0, 0);
    // lueur dorée
    ctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
    ctx.globalCompositeOperation = 'lighter';
    for (const [lx, ly, r] of lights) {
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r * 0.7);
      g.addColorStop(0, `rgba(255, 170, 70, ${0.32 * nightF})`); g.addColorStop(1, 'rgba(255, 140, 40, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(lx, ly, r * 0.7, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  } else {
    // jour : léger voile doré de fin d'après-midi
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.3, cv.width / 2, cv.height / 2, cv.width * 0.75);
    g.addColorStop(0, 'rgba(255, 190, 110, 0)'); g.addColorStop(1, 'rgba(160, 60, 80, 0.28)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
  }

  // noms (le jour, ou le sien)
  ctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
  ctx.font = '600 15px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  const hidden = (w) => occluders.some((o) => o.base > w.y && o.base < 900 && w.x > o.x + 10 && w.x < o.x + o.w - 10 && w.y - 50 > o.y && w.y - 50 < o.y + o.h);
  for (const w of walkers) {
    if (nightF > 0.5 && w !== me) continue;
    if (w !== me && hidden(w)) continue;
    const y = w.y - PIVOT_Y * K - 8;
    const tw = ctx.measureText(w.name).width + 16;
    ctx.fillStyle = w === me ? '#f4c979' : 'rgba(255, 248, 234, 0.9)';
    roundRect(w.x - tw / 2, y - 15, tw, 21, 10); ctx.fill();
    ctx.fillStyle = '#3b2f3a'; ctx.fillText(w.name, w.x, y);
  }

  $('#act').style.display = !me.inside && nearDoor() ? 'block' : 'none';
  $('#act').innerHTML = '<kbd>E</kbd> Entrer chez moi';
  $('#inside2').classList.toggle('show', me.inside);
  $('#tEnter').disabled = !me.inside && !nearDoor();
  $('#tEnter').textContent = me.inside ? 'Sortir' : 'Entrer chez moi';
  $('#tLantern').style.display = nightF > 0.5 ? '' : 'none';
  requestAnimationFrame(frame);
}
window.__t2d = { me, bots, setNight };
requestAnimationFrame(frame);
