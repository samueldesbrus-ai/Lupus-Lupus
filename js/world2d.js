// Le grand village : collisions, lieux, positions de départ (pixels du monde).
// Partagé par l'hôte (règles, bots) et par l'affichage. Les données viennent de carte.js (tools/carte.py).
import { CARTE } from './carte.js?v=20261201232803';

export const MAP = { w: CARTE.W, h: CARTE.H };
const BY = Object.fromEntries(CARTE.buildings.map((b) => [b.id, b]));
export const BUILDINGS = BY;

// Chaumières (on peut y entrer) : porte et emprise
export const HOUSES = CARTE.houses.map((id) => ({ id, door: { ...BY[id].door }, b: BY[id] }));
export const PLACE = { x: CARTE.place.x, z: CARTE.place.z };
export const WELL = { x: BY.puits.x, z: BY.puits.z };
export const BELL = { x: CARTE.spots.cloche.x, z: CARTE.spots.cloche.z };
export const HALL = { ...BY.halle.door };
export const SPOTS = CARTE.spots;

// Postes de l'épreuve du colporteur (un mini-jeu chacun)
export const STATIONS = [
  { id: 'puits', x: CARTE.spots.puits.x, z: CARTE.spots.puits.z, label: "Tirer de l'eau", obj: 'bol', son: 'seau' },
  { id: 'bois', x: 690, z: 1145, label: 'Fendre du bois', obj: 'buches', son: 'hache' },
  { id: 'moulin', x: CARTE.spots.moulin.x, z: CARTE.spots.moulin.z, label: 'Moudre le grain', obj: 'sac', son: 'seau' },
  { id: 'herbes', x: 845, z: 1765, label: 'Trier les herbes', obj: 'panier', son: 'carte' },
];
export const STATION_RANGE = 115;

export const SPEED = 230; // pixels par seconde
export const RANGE = { kill: 78, report: 100, house: 60, bell: 120 };

// ---------- rivière ----------
const RP = CARTE.river.pts;
export function riverX(z) {
  const i = Math.max(0, Math.min(RP.length - 2, Math.floor((z - RP[0][1]) / 40)));
  const [x0, z0] = RP[i], [x1, z1] = RP[i + 1];
  return x0 + (x1 - x0) * ((z - z0) / (z1 - z0));
}
const DECK = CARTE.bridge.deck;
export const onBridge = (x, z) => x > DECK[0] && x < DECK[2] && z > DECK[1] && z < DECK[3];

// ---------- forêt : bordure + clairières ----------
const EDGE = CARTE.edge;
function insideEdge(x, z) {
  let c = false;
  for (let i = 0, j = EDGE.length - 1; i < EDGE.length; j = i++) {
    const [xi, zi] = EDGE[i], [xj, zj] = EDGE[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const inClearing = (x, z) => CARTE.clearings.some((c) => ((x - c.x) / c.rx) ** 2 + ((z - c.z) / c.rz) ** 2 < 1);
export const walkableGround = (x, z) => insideEdge(x, z) || inClearing(x, z);

// ---------- obstacles (grille pour aller vite) ----------
const CELL = 200;
const grid = new Map();
const add = (o) => {
  for (let gx = Math.floor(o.x0 / CELL); gx <= Math.floor(o.x1 / CELL); gx++)
    for (let gz = Math.floor(o.z0 / CELL); gz <= Math.floor(o.z1 / CELL); gz++) {
      const k = gx + ',' + gz;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(o);
    }
};
for (const b of CARTE.buildings) {
  for (const r of b.rects || [b.rect]) add({ t: 'r', x0: r[0], z0: r[1], x1: r[2], z1: r[3] });
}
for (const p of CARTE.props) {
  if (!p.solid) continue;
  if (p.solid === 'tronc') add({ t: 'e', cx: p.x, cz: p.z - 4, rx: 20 * p.s, rz: 10 * p.s, x0: p.x - 30, z0: p.z - 20, x1: p.x + 30, z1: p.z + 10 });
  else if (p.solid === 'petit') { const rx = 26 * p.s + 10; add({ t: 'e', cx: p.x, cz: p.z - 8, rx, rz: 14, x0: p.x - rx, z0: p.z - 24, x1: p.x + rx, z1: p.z + 8 }); }
  else if (p.solid === 'boite') add({ t: 'e', cx: p.x, cz: p.z - 12, rx: p.hw, rz: 20, x0: p.x - p.hw, z0: p.z - 34, x1: p.x + p.hw, z1: p.z + 10 });
  else if (p.solid === 'barriere') { const hw = 165 * p.s; add({ t: 'r', x0: p.x - hw, z0: p.z - 18, x1: p.x + hw, z1: p.z - 2 }); }
}

export function blocked(x, z) {
  if (x < 20 || z < 20 || x > MAP.w - 20 || z > MAP.h - 20) return true;
  if (!walkableGround(x, z)) return true;
  if (Math.abs(x - riverX(z)) < CARTE.river.hw + 8 && !onBridge(x, z)) return true;
  const cell = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
  if (cell) for (const o of cell) {
    if (o.t === 'r') { if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) return true; }
    else if (((x - o.cx) / o.rx) ** 2 + ((z - o.cz) / o.rz) ** 2 < 1) return true;
  }
  return false;
}

// Déplacement avec glissement le long des obstacles.
export function step(x, z, dx, dz) {
  const nx = x + dx, nz = z + dz;
  if (!blocked(nx, nz)) return [nx, nz];
  if (!blocked(nx, z)) return [nx, z];
  if (!blocked(x, nz)) return [x, nz];
  return [x, z];
}

// Places autour du puits pour la réunion.
export function meetingSpot(i, n) {
  const a = (i / n) * Math.PI * 2 + Math.PI / 2;
  let r = 1, x, z;
  do {
    x = PLACE.x + Math.cos(a) * 250 * r;
    z = PLACE.z + 10 + Math.sin(a) * 150 * r;
    r += 0.1;
  } while (blocked(x, z) && r < 3);
  return { x, z };
}

export function randomSpot() {
  let x, z, n = 0;
  do { x = 300 + Math.random() * 2600; z = 350 + Math.random() * 1650; n++; } while ((blocked(x, z) || blocked(x, z + 30)) && n < 200);
  return { x, z };
}

// Direction de planche (0 face … 7 3/4 avant gauche) d'après un déplacement à l'écran.
export function dirFrom(dx, dz) {
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

// Où se trouve un point, en mots (pour orienter les joueurs)
export function describe(x, z) {
  const ns = z < PLACE.z - 250 ? 'nord' : z > PLACE.z + 250 ? 'sud' : '';
  const ew = x < PLACE.x - 350 ? 'ouest' : x > PLACE.x + 350 ? 'est' : '';
  if (!ns && !ew) return 'près de la place';
  return 'au ' + (ns && ew ? `${ns}-${ew}` : ns || ew) + ' de la place';
}
