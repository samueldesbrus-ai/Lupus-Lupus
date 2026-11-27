// Disposition du village (d'après le croquis) : chaumières dispersées, colline devant,
// chemin qui serpente vers le fond, sapins autour, place avec le puits au centre.

export const BOARD = { minX: -25, maxX: 25, minZ: -18.5, maxZ: 17 };
export const PLACE = { x: 0, z: -1 };
export const BELL = { x: 3.2, z: -2.6 };
export const HILL = { x: -1, z: 11, rx: 6.5, rz: 4.5 };

// Chemin : du bord avant droit jusqu'à la place, puis vers la forêt au fond.
export const PATH = [
  [17, 19], [13, 13], [9.5, 7], [5.5, 2.5], [2.2, 0.4], [0, -1], [2.2, -3.6], [7, -7], [10.5, -12.5], [12, -21],
];

const SPOTS = [
  [-8, -10], [-1.5, -11.5], [5, -11], [-15, 4], [16, 5], [-14, -5],
  [15, -4], [-21, -1], [21, -11], [-9, 5.5], [8.5, 0.5], [-20, -12],
];

// Couleurs pastel des murs, en papier.
const WALLS = ['#f6e3c8', '#f3d1cf', '#d9e7d1', '#d5e1ee', '#efe0b8', '#e6d4ea',
  '#f6dcc0', '#d8ebe6', '#f1d6c1', '#e2e6c6', '#f0cfd8', '#dbe0f0'];

export const HOUSES = SPOTS.map(([x, z], i) => {
  const rot = Math.atan2(PLACE.x - x, PLACE.z - z); // la façade (+z local) regarde la place
  const fx = Math.sin(rot), fz = Math.cos(rot);
  return { x, z, rot, wall: WALLS[i], door: { x: x + fx * 2.3, z: z + fz * 2.3 }, scale: 0.92 + ((i * 37) % 10) / 60 };
});

export const TREES = [
  [-24, -17], [-19.5, -16.5], [-15, -17.5], [-11, -16], [-5.5, -17.5], [0.5, -16.8], [5.5, -16.2],
  [16, -17.5], [20, -16], [24, -14.5], [-24.5, -7], [-25, 6], [-23.5, 13], [24.5, -3], [24, 7],
  [22, 13.5], [-17.5, -8.5], [12.3, -7.2], [-20, 15], [8, 15.5], [-12, 13.5], [-6.5, 16.5], [5.5, 13],
].map(([x, z], i) => ({ x, z, h: 4.2 + ((i * 53) % 7) * 0.45 }));

export const WELL = { x: PLACE.x, z: PLACE.z, r: 1.4 };

// Cachettes : buissons et meules assez hauts pour disparaître derrière.
export const HIDES = [
  { x: -4.5, z: 5.5, type: 'buisson' }, { x: 18.5, z: 0.5, type: 'buisson' }, { x: -17.5, z: 1.5, type: 'buisson' },
  { x: 3, z: -14.5, type: 'buisson' }, { x: -11, z: 10, type: 'buisson' }, { x: 12.5, z: 10.5, type: 'buisson' },
  { x: -11.5, z: -1, type: 'meule' }, { x: 7.5, z: 9, type: 'meule' }, { x: 20, z: 8.5, type: 'meule' }, { x: -7, z: -14.5, type: 'meule' },
].map((h) => ({ ...h, r: h.type === 'meule' ? 1.35 : 1.1 }));

// Clôtures décoratives [x, z, angle, longueur]
export const FENCES = [[-19, 6.5, 0.3, 4], [11.5, 3.5, -0.5, 3.5], [-3.5, -15.5, 0, 4], [22, -5.5, 1.4, 4], [-23, -6, 1.6, 3.5]];

const CIRCLES = [
  ...HOUSES.map((h) => ({ x: h.x, z: h.z, r: 2.3 * h.scale })),
  ...TREES.map((t) => ({ x: t.x, z: t.z, r: 0.75 })),
  { x: WELL.x, z: WELL.z, r: WELL.r + 0.3 },
  { x: BELL.x, z: BELL.z, r: 0.45 },
  ...HIDES.map((h) => ({ x: h.x, z: h.z, r: h.r })),
];

// Repousse un point hors des obstacles et du plateau.
export function collide(x, z, r = 0.45) {
  for (const c of CIRCLES) {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
    if (d < m && d > 1e-4) { x = c.x + (dx / d) * m; z = c.z + (dz / d) * m; }
  }
  // colline (ellipse)
  const ex = (x - HILL.x) / (HILL.rx + r), ez = (z - HILL.z) / (HILL.rz + r), e = Math.hypot(ex, ez);
  if (e < 1 && e > 1e-4) { x = HILL.x + (ex / e) * (HILL.rx + r); z = HILL.z + (ez / e) * (HILL.rz + r); }
  x = Math.max(BOARD.minX, Math.min(BOARD.maxX, x));
  z = Math.max(BOARD.minZ, Math.min(BOARD.maxZ, z));
  return [x, z];
}

// Direction de la planche de sprites (0 face, 1 3/4 avant droit, 2 profil droit, 3 3/4 arrière droit,
// 4 dos, 5 3/4 arrière gauche, 6 profil gauche, 7 3/4 avant gauche) d'après un déplacement à l'écran.
export function dirFrom(dx, dz) {
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}
