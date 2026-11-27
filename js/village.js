// Le village en papier découpé, posé comme un plateau de jeu sur une table.
import * as THREE from 'three';
import { mat, cut, poly, blob, circle, roundRect, glowTexture, paperTexture, rng, EDGE } from './paper.js';
import { PLACE, BELL, HILL, PATH, HOUSES, TREES, WELL, HIDES, FENCES } from './layout.js';

const flat = (m, y) => { m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, map: paperTexture(), ...extra });

const DAY = { bg: '#f1e2cf', hemiSky: '#fff6e8', hemiGround: '#b9c8a0', hemi: 1.7, sun: 2.3, sunColor: '#fff1dc' };
const NIGHT = { bg: '#191c44', hemiSky: '#5562b0', hemiGround: '#1d1d45', hemi: 0.3, sun: 0.42, sunColor: '#a3b2ff' };

// Texture de pierres pour les murs des chaumières.
let stoneTex = null;
function stoneTexture() {
  if (stoneTex) return stoneTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d9cfc2'; g.fillRect(0, 0, 256, 256);
  const r = rng(4);
  for (let row = 0; row < 8; row++) {
    let x = row % 2 ? -16 : 0;
    while (x < 256) {
      const w = 34 + r() * 22, h = 28;
      const l = 236 + r() * 16;
      g.fillStyle = `rgb(${l},${l - 6 - r() * 6},${l - 14 - r() * 6})`;
      g.beginPath(); g.roundRect(x + 2, row * 32 + 2, w - 4, h, 9); g.fill();
      x += w;
    }
  }
  stoneTex = new THREE.CanvasTexture(c);
  stoneTex.colorSpace = THREE.SRGBColorSpace;
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  return stoneTex;
}

export class Village {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.houses = [];
    this.night = 0;
    this.buildLights();
    this.buildTable();
    this.buildGround();
    this.buildPath();
    this.buildHill();
    this.buildPlace();
    HOUSES.forEach((h, i) => this.buildHouse(h, i));
    TREES.forEach((t) => this.buildTree(t));
    HIDES.forEach((h) => (h.type === 'meule' ? this.buildStack(h) : this.buildBush(h)));
    FENCES.forEach((f) => this.buildFence(f));
    this.buildTufts();
    this.buildBackdrop();
    this.setNight(0);
  }

  // ---------- Lumières ----------
  buildLights() {
    this.hemi = new THREE.HemisphereLight(DAY.hemiSky, DAY.hemiGround, DAY.hemi);
    this.sun = new THREE.DirectionalLight(DAY.sunColor, DAY.sun);
    this.sun.position.set(-14, 26, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 1, far: 90 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
  }

  // ---------- Table et plateau ----------
  buildTable() {
    const table = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat('#9a7356'));
    flat(table, -1.05);
    this.root.add(table);
    const board = cut(roundRect(56, 42, 2.6), '#cfe3b0', 1.0, { edge: '#c9a37d' });
    flat(board, -0.5);
    board.position.z = -1;
    board.castShadow = false;
    this.root.add(board);
  }

  buildGround() {
    const r = rng(11);
    const greens = ['#c4dca4', '#d7e9ba', '#bdd69d', '#dcebc3', '#cbe2ae'];
    for (let i = 0; i < 12; i++) {
      const m = cut(blob(4 + r() * 6, 3 + r() * 4, 0.1, 30, i), greens[i % greens.length], 0.02, { shadow: false });
      flat(m, 0.012 + i * 0.002);
      m.position.x = -22 + r() * 44;
      m.position.z = -18 + r() * 33;
      m.rotation.z = r() * Math.PI;
      this.root.add(m);
    }
  }

  buildPath() {
    const curve = new THREE.CatmullRomCurve3(PATH.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const n = 140, left = [], right = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = curve.getPoint(t), d = curve.getTangent(t);
      const w = 1.15 + Math.sin(t * 40) * 0.08;
      left.push([p.x - d.z * w, -(p.z + d.x * w)]);
      right.push([p.x + d.z * w, -(p.z - d.x * w)]);
    }
    const m = cut(poly([...left, ...right.reverse()]), '#efdcb6', 0.02, { shadow: false });
    flat(m, 0.034);
    this.root.add(m);
    // pas japonais
    const r = rng(5);
    for (let i = 0; i < 26; i++) {
      const p = curve.getPoint((i + 0.5) / 26);
      const s = cut(blob(0.32 + r() * 0.12, 0.24 + r() * 0.08, 0.1, 14, i), '#e2cba1', 0.03, { shadow: false });
      flat(s, 0.05);
      s.position.x = p.x + (r() - 0.5) * 1.2;
      s.position.z = p.z + (r() - 0.5) * 1.2;
      this.root.add(s);
    }
  }

  buildHill() {
    const cols = ['#a9cf8f', '#c0dca4', '#9fc786', '#c9e2ae', '#b2d596', '#d2e8b9'];
    for (let k = 0; k < 6; k++) {
      const s = 1 - k * 0.155;
      const m = cut(blob(HILL.rx * s, HILL.rz * s, 0.05, 36, k + 3), cols[k], 0.42);
      flat(m, k * 0.42 + 0.21);
      m.position.x = HILL.x + k * 0.12;
      m.position.z = HILL.z - k * 0.1;
      this.root.add(m);
    }
  }

  buildPlace() {
    const p = cut(blob(5.8, 5.4, 0.05, 32, 2), '#f1e3c6', 0.02, { shadow: false });
    flat(p, 0.04);
    p.position.set(PLACE.x, 0.04, PLACE.z);
    this.root.add(p);
    const r = rng(3);
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2, d = 2 + r() * 3.3;
      const s = cut(blob(0.28, 0.2, 0.1, 12, i), '#e4d1ae', 0.02, { shadow: false });
      flat(s, 0.055);
      s.position.x = PLACE.x + Math.cos(a) * d;
      s.position.z = PLACE.z + Math.sin(a) * d;
      this.root.add(s);
    }
    // puits
    const g = new THREE.Group();
    g.position.set(WELL.x, 0, WELL.z);
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.95, 16), mat('#cdc6da'));
    stone.position.y = 0.47; stone.castShadow = stone.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.14, 16), mat('#b7afc9'));
    rim.position.y = 0.98; rim.castShadow = true;
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), mat('#8fb5d6'));
    flat(water, 0.9);
    g.add(stone, rim, water);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.16), mat('#9b7653'));
      post.position.set(sx * 1.0, 1.15, 0); post.castShadow = true;
      g.add(post);
    }
    const roof = cut(poly([[-1.5, 0], [1.5, 0], [0, 0.9]]), '#e8a59c', 1.3);
    roof.position.y = 2.25;
    g.add(roof);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.3, 10), mat('#c08f6a'));
    bucket.position.set(0, 1.6, 0); bucket.castShadow = true;
    g.add(bucket);
    this.root.add(g);
    // cloche d'urgence
    const b = new THREE.Group();
    b.position.set(BELL.x, 0, BELL.z);
    const bp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.0, 0.18), mat('#8e6a4c'));
    bp.position.y = 1.5; bp.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.14), mat('#8e6a4c'));
    arm.position.set(0.38, 2.9, 0);
    this.bell = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.36, 0.5, 14), mat('#ecc66d'));
    this.bell.position.set(0.72, 2.55, 0); this.bell.castShadow = true;
    b.add(bp, arm, this.bell);
    this.root.add(b);
  }

  // ---------- Chaumières ----------
  buildHouse(h, i) {
    const g = new THREE.Group();
    g.position.set(h.x, 0, h.z);
    g.rotation.y = h.rot;
    g.scale.setScalar(h.scale);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 2.6), new THREE.MeshLambertMaterial({ color: h.wall, map: stoneTexture() }));
    walls.position.y = 1.1; walls.castShadow = walls.receiveShadow = true;
    g.add(walls);
    for (const z of [1.3, -1.3]) {
      const gab = cut(poly([[-1.5, 0], [1.5, 0], [0, 1.5]]), h.wall, 0.05);
      gab.position.set(0, 2.2, z);
      g.add(gab);
    }
    // toit de chaume : deux couches de papier frangé par pente
    const a = Math.PI / 4, L = 2.85, ridge = 3.72;
    const fringe = (len, half) => {
      const pts = [[0, -half], [0, half]];
      const n = 9, steps = n * 6;
      for (let k = 0; k <= steps; k++) {
        const f = (k % 6) / 6;
        pts.push([len - 0.2 + 0.2 * Math.sin(Math.PI * f), half - (2 * half * k) / steps]);
      }
      return poly(pts);
    };
    for (const side of [1, -1]) {
      const x = new THREE.Vector3(side * Math.cos(a), -Math.sin(a), 0);
      const y = new THREE.Vector3(0, 0, -side);
      const z = new THREE.Vector3().crossVectors(x, y);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      const layers = [[1, '#e0a04a', 0.07], [0.68, '#ebb55c', 0.19], [0.38, '#f4c979', 0.3]];
      for (const [k, col, off] of layers) {
        const m = cut(fringe(L * k, 1.72 - off * 0.1), col, 0.12, { edge: '#f7dfae' });
        m.quaternion.copy(q);
        m.position.set(0, ridge, 0).addScaledVector(z, off);
        g.add(m);
      }
    }
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 3.5), mat('#d99a45'));
    cap.position.y = ridge + 0.2; cap.castShadow = true;
    g.add(cap);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.25, 0.46), new THREE.MeshLambertMaterial({ color: '#cfc4ba', map: stoneTexture() }));
    chim.position.set(-0.85, 3.4, -0.55); chim.castShadow = true;
    g.add(chim);
    // porte (prend la couleur du joueur qui habite ici)
    const ds = new THREE.Shape();
    ds.moveTo(-0.42, 0); ds.lineTo(0.42, 0); ds.lineTo(0.42, 1.02);
    ds.absarc(0, 1.02, 0.42, 0, Math.PI, false); ds.lineTo(-0.42, 0);
    const door = cut(ds, '#a7826a', 0.06);
    door.position.set(-0.55, 0.02, 1.33);
    const knob = cut(circle(0.06), '#f5e6c8', 0.04);
    knob.position.set(-0.27, 0.75, 1.38);
    g.add(door, knob);
    // fenêtre
    const frame = cut(roundRect(0.78, 0.78, 0.12), '#fff8ea', 0.05);
    frame.position.set(0.75, 1.3, 1.33);
    const glassMat = new THREE.MeshBasicMaterial({ color: '#5d618a' });
    const glass = new THREE.Mesh(new THREE.ShapeGeometry(roundRect(0.56, 0.56, 0.08)), glassMat);
    glass.position.set(0.75, 1.3, 1.365);
    const bar1 = cut(poly([[-0.29, -0.03], [0.29, -0.03], [0.29, 0.03], [-0.29, 0.03]]), '#fff8ea', 0.02, { shadow: false });
    bar1.position.set(0.75, 1.3, 1.38);
    const bar2 = bar1.clone(); bar2.rotation.z = Math.PI / 2;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffcf7a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    glow.scale.set(3.2, 3.2, 1);
    glow.position.set(0.75, 1.3, 1.6);
    g.add(frame, glass, bar1, bar2, glow);
    this.root.add(g);
    // matériaux propres à la maison, pour pouvoir l'effacer quand elle cache le joueur
    const mats = [];
    g.traverse((o) => {
      if (!o.isMesh || o === glass) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.push(m));
    });
    mats.push(glassMat);
    this.houses.push({ door, glassMat, glow, lit: false, group: g, mats, alpha: 1, x: h.x, z: h.z });
  }

  setOwners(players) {
    const col = new Map(players.filter((p) => p.house != null).map((p) => [p.house, p.color]));
    this.houses.forEach((h, i) => h.door.material[0].color.set(col.get(i) || '#a7826a'));
  }

  // Efface les maisons situées entre la caméra et le joueur.
  fade(px, pz, dt) {
    for (const h of this.houses) {
      const front = h.z > pz - 0.6 && h.z - pz < 7.5 && Math.abs(h.x - px) < 3.4;
      const target = front ? 0.22 : 1;
      if (Math.abs(h.alpha - target) < 0.01) continue;
      h.alpha += (target - h.alpha) * Math.min(1, dt * 8);
      const tr = h.alpha < 0.99;
      for (const m of h.mats) {
        if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
        m.opacity = h.alpha;
      }
    }
  }

  setLit(i, on) { if (this.houses[i]) this.houses[i].lit = on; }

  // ---------- Sapins ----------
  buildTree(t) {
    const g = new THREE.Group();
    g.position.set(t.x, 0, t.z);
    const k = t.h / 5;
    const trunk = cut(poly([[-0.17, 0], [0.17, 0], [0.13, t.h * 0.3], [-0.13, t.h * 0.3]]), '#a07a5c', 0.08);
    g.add(trunk);
    const cols = ['#5f9a7c', '#72ab8c', '#86bb9c', '#9bcab0'];
    for (const ry of [0, Math.PI / 2]) {
      const half = new THREE.Group();
      half.rotation.y = ry;
      for (let i = 0; i < 4; i++) {
        const w = (1.25 - i * 0.24) * k, h = t.h * 0.36, y = t.h * 0.16 + i * t.h * 0.19;
        const tier = cut(poly([[-w, 0], [-w * 0.45, 0.16], [0, 0.02], [w * 0.45, 0.16], [w, 0], [0, h]]), cols[i], 0.07);
        tier.position.set(0, y, 0.01 * i);
        half.add(tier);
      }
      g.add(half);
    }
    this.root.add(g);
  }

  // ---------- Cachettes ----------
  buildBush(b) {
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.z);
    const cols = ['#3f8c80', '#53a090', '#6ab5a2'];
    for (const ry of [0, Math.PI / 2]) {
      const half = new THREE.Group();
      half.rotation.y = ry;
      [[-0.6, 1.0, 1.0], [0.6, 1.05, 1.0], [0, 1.95, 1.1], [0.05, 0.75, 1.35]].forEach(([x, y, r], i) => {
        const m = cut(blob(r, r * 0.85, 0.12, 18, i + b.x), cols[i % 3], 0.08);
        m.position.set(x, y, 0.02 * i);
        half.add(m);
      });
      g.add(half);
    }
    this.root.add(g);
  }

  buildStack(h) {
    const g = new THREE.Group();
    g.position.set(h.x, 0, h.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 2.1, 14), mat('#e6b45a'));
    base.position.y = 1.05;
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.28, 1.7, 14), mat('#f0c56f'));
    top.position.y = 2.95;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.27, 1.27, 0.18, 14), mat('#c98f3c'));
    band.position.y = 1.95;
    [base, top, band].forEach((m) => { m.castShadow = m.receiveShadow = true; g.add(m); });
    this.root.add(g);
  }

  buildFence([x, z, a, len]) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = a;
    const wood = mat('#9b7351');
    const n = Math.round(len / 1.3);
    for (let i = 0; i <= n; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.16), wood);
      p.position.set(-len / 2 + (i * len) / n, 0.5, 0); p.castShadow = true;
      g.add(p);
    }
    for (const y of [0.4, 0.78]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(len + 0.3, 0.12, 0.08), mat('#a98160'));
      r.position.y = y; r.castShadow = true;
      g.add(r);
    }
    this.root.add(g);
  }

  // ---------- Herbes et fleurs ----------
  buildTufts() {
    const r = rng(21);
    const greens = ['#8fbf7f', '#a3cc8e', '#7db37a'];
    const petals = ['#f7b2bd', '#fde2a7', '#c8b6ff', '#ffffff', '#ffc9a3'];
    const far = (x, z) => HOUSES.every((h) => Math.hypot(h.x - x, h.z - z) > 3) && HIDES.every((h) => Math.hypot(h.x - x, h.z - z) > 1.8) &&
      Math.hypot((x - HILL.x) / HILL.rx, (z - HILL.z) / HILL.rz) > 1.05 && Math.hypot(x - PLACE.x, z - PLACE.z) > 6;
    let n = 0;
    while (n < 110) {
      const x = -25 + r() * 50, z = -19 + r() * 36;
      if (!far(x, z)) continue;
      n++;
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = r() * Math.PI;
      if (n % 3) {
        const s = 0.7 + r() * 0.6;
        const tuft = cut(poly([[-0.35, 0], [-0.25, 0.45], [-0.1, 0.12], [0, 0.55], [0.1, 0.12], [0.25, 0.42], [0.35, 0]]), greens[n % 3], 0.03, { shadow: false });
        tuft.scale.setScalar(s);
        g.add(tuft);
      } else {
        const stem = cut(poly([[-0.025, 0], [0.025, 0], [0.025, 0.5], [-0.025, 0.5]]), '#7db37a', 0.02, { shadow: false });
        const head = cut(blob(0.13, 0.13, 0.25, 10, n), petals[n % petals.length], 0.03, { shadow: false });
        head.position.y = 0.55;
        const heart = cut(circle(0.045), '#f3c04f', 0.02, { shadow: false });
        heart.position.set(0, 0.55, 0.03);
        g.add(stem, head, heart);
      }
      this.root.add(g);
    }
  }

  // ---------- Décor du fond (comme un livre pop-up) ----------
  buildBackdrop() {
    const sky = (top, bottom) => {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 256;
      const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, top); gr.addColorStop(1, bottom);
      g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const plane = new THREE.PlaneGeometry(170, 70);
    this.skyDay = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: sky('#b9d7ee', '#fde6d2'), fog: false }));
    this.skyNight = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: sky('#0c0b24', '#3d3060'), transparent: true, opacity: 0, fog: false }));
    this.skyDay.position.set(0, 24, -25);
    this.skyNight.position.set(0, 24, -24.9);
    this.root.add(this.skyDay, this.skyNight);
    // collines en silhouettes
    const layers = [[-21.6, 3.2, '#b7d2bd', 1], [-22.6, 5.4, '#a6c3cc', 2], [-23.6, 8, '#c4c6e2', 3]];
    for (const [z, amp, col, seed] of layers) {
      const pts = [[-90, -2]];
      for (let x = -90; x <= 90; x += 3) pts.push([x, amp * (0.55 + 0.3 * Math.sin(x * 0.07 + seed) + 0.15 * Math.sin(x * 0.19 + seed * 2))]);
      pts.push([90, -2]);
      const m = cut(poly(pts), col, 0.1, { shadow: false });
      m.position.set(0, -0.5, z);
      this.root.add(m);
    }
    // soleil, nuages, lune, étoiles
    this.dayItems = new THREE.Group();
    this.nightItems = new THREE.Group();
    const flatBasic = (shape, color, depth = 0.05) => {
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 18 });
      return new THREE.Mesh(geo, basic(color));
    };
    const rays = [];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 2.6 : 3.3; rays.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const sunRays = flatBasic(poly(rays), '#ffe3a1');
    const sunDisc = flatBasic(circle(2.1), '#ffd27f');
    sunDisc.position.z = 0.08;
    const sun = new THREE.Group(); sun.add(sunRays, sunDisc); sun.position.set(8, 16, -24.3);
    this.dayItems.add(sun);
    for (const [x, y, s] of [[-14, 14, 1], [-4, 18, 0.8], [18, 12.5, 1.1], [-26, 17, 0.9]]) {
      const cl = flatBasic(blob(2.6 * s, 1.1 * s, 0.18, 20, x), '#ffffff');
      cl.position.set(x, y, -24.2);
      this.dayItems.add(cl);
    }
    const moon = new THREE.Shape();
    const R = 2;
    moon.moveTo(R * Math.cos(Math.PI / 4), R * Math.sin(Math.PI / 4));
    moon.absarc(0, 0, R, Math.PI / 4, -Math.PI / 4 + Math.PI * 2, false);
    moon.quadraticCurveTo(-2.1, 0, R * Math.cos(Math.PI / 4), R * Math.sin(Math.PI / 4));
    const m = flatBasic(moon, '#fff1c2', 0.08);
    m.position.set(8, 16, -24.3);
    m.rotation.z = -0.5;
    this.nightItems.add(m);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#bfc8ff', blending: THREE.AdditiveBlending, transparent: true, opacity: 0.35, depthWrite: false, fog: false }));
    halo.scale.set(11, 11, 1); halo.position.set(8, 16, -24.4);
    this.nightItems.add(halo);
    const r = rng(9);
    for (let i = 0; i < 45; i++) {
      const s = 0.12 + r() * 0.2;
      const st = flatBasic(poly([[0, s * 2], [s * 0.4, s * 0.4], [s * 2, 0], [s * 0.4, -s * 0.4], [0, -s * 2], [-s * 0.4, -s * 0.4], [-s * 2, 0], [-s * 0.4, s * 0.4]]), '#fff6d6', 0.02);
      st.position.set(-60 + r() * 120, 7 + r() * 26, -24.6);
      this.nightItems.add(st);
    }
    this.root.add(this.dayItems, this.nightItems);
  }

  // ---------- Jour / nuit ----------
  setNight(t) {
    this.night = t;
    const L = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), t);
    this.scene.background = L(DAY.bg, NIGHT.bg);
    this.hemi.color = L(DAY.hemiSky, NIGHT.hemiSky);
    this.hemi.groundColor = L(DAY.hemiGround, NIGHT.hemiGround);
    this.hemi.intensity = DAY.hemi + (NIGHT.hemi - DAY.hemi) * t;
    this.sun.color = L(DAY.sunColor, NIGHT.sunColor);
    this.sun.intensity = DAY.sun + (NIGHT.sun - DAY.sun) * t;
    this.sun.position.set(-14 + 26 * t, 26, 18);
    this.skyNight.material.opacity = t;
    this.dayItems.visible = t < 0.5;
    this.nightItems.visible = t >= 0.5;
    for (const h of this.houses) {
      const on = h.lit && t > 0.3;
      h.glassMat.color.set(on ? '#ffd786' : t > 0.5 ? '#2b2d4a' : '#5d618a');
      h.glow.material.opacity = on ? 0.8 * t : 0;
    }
  }

  update(dt, time) {
    this.bell.rotation.z = Math.sin(time * 1.3) * 0.04 + (this.ring > 0 ? Math.sin(time * 25) * 0.35 * this.ring : 0);
    if (this.ring > 0) this.ring = Math.max(0, this.ring - dt * 0.5);
  }
}
