// Le village en 2D : positions en pixels de l'image du décor (1672 × 941).
// Partagé par l'hôte (règles, bots) et par l'affichage.

export const MAP = { w: 1672, h: 941 };
export const BOUNDS = { x0: 30, x1: 1640, y0: 125, y1: 812 };

// Chaumières : emprise au sol (pour bloquer), porte, fenêtre (lueur quand quelqu'un est dedans).
export const HOUSES = [
  { rect: [284, 232, 566, 300], door: { x: 478, z: 312 }, win: [366, 232] },
  { rect: [1128, 234, 1416, 302], door: { x: 1320, z: 314 }, win: [1208, 232] },
  { rect: [95, 724, 392, 794], door: { x: 300, z: 806 }, win: [180, 720] },
  { rect: [1288, 724, 1584, 794], door: { x: 1490, z: 806 }, win: [1368, 720] },
];

export const WELL = { x: 829, z: 522, rx: 104, rz: 38 };
// L'alerte se donne au puits ; les réunions se tiennent tout autour.
export const BELL = { x: 829, z: 585 };
export const PLACE = { x: 829, z: 560 };

// Troncs des sapins [x, y, rayon]
const TREES = [[134, 299, 34], [1558, 327, 34], [1029, 251, 34], [681, 250, 34], [108, 501, 34], [1608, 539, 26]];

export const SPEED = 230; // pixels par seconde
export const RANGE = { kill: 75, report: 95, house: 50, bell: 140 };

export function blocked(x, z) {
  if (x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.y0 || z > BOUNDS.y1) return true;
  if (((x - WELL.x) / WELL.rx) ** 2 + ((z - WELL.z) / WELL.rz) ** 2 < 1) return true;
  for (const h of HOUSES) { const [x0, y0, x1, y1] = h.rect; if (x > x0 && x < x1 && z > y0 && z < y1) return true; }
  for (const [tx, tz, r] of TREES) if (((x - tx) / r) ** 2 + ((z - tz) / 14) ** 2 < 1) return true;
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
  let r = 1;
  let x, z;
  do {
    x = PLACE.x + Math.cos(a) * 230 * r;
    z = WELL.z + 20 + Math.sin(a) * 125 * r;
    r += 0.12;
  } while (blocked(x, z) && r < 3);
  return { x, z };
}

export function randomSpot() {
  let x, z;
  do { x = 80 + Math.random() * 1510; z = 320 + Math.random() * 480; } while (blocked(x, z));
  return { x, z };
}

// Direction de planche (0 face … 7 3/4 avant gauche) d'après un déplacement à l'écran.
export function dirFrom(dx, dz) {
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}
