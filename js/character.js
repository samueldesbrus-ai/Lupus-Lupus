// Personnage animé à partir d'une planche de sprites en 8 directions (format du Villageois 03).
// La planche se pose debout dans le décor : on peut passer derrière une maison et disparaître.
import * as THREE from 'three';
import { glowTexture, cut, roundRect, poly } from './paper.js';

const BASE = document.documentElement.dataset.base || '';

// Planches disponibles. Chaque cellule : pivot au sol à (128, 228) sur 256 px.
const SHEETS = {
  repos: { file: 'repos', cols: 4, rows: 8, dur: [520, 120, 520, 110] },
  marche: { file: 'marche', cols: 8, rows: 8, dur: [95, 95, 95, 95, 95, 95, 95, 95] },
};
const PIVOT_Y = 1 - 228 / 256;
const SIZE = 2.7; // taille d'une cellule dans le monde

const textures = {};
function sheetTexture(skin, name) {
  const key = skin + '/' + name;
  if (!textures[key]) {
    const t = new THREE.TextureLoader().load(`${BASE}assets/sprites/${skin}/${SHEETS[name].file}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures[key] = t;
  }
  return textures[key];
}

export { dirFrom } from './layout.js';

export class Character {
  constructor(color, name, skin = 'villageois03', { xray = false } = {}) {
    this.skin = skin;
    this.root = new THREE.Group();
    this.dir = 0;
    this.anim = 'repos';
    this.frame = 0;
    this.frameT = 0;
    this.dead = false;
    this.ghost = false;
    this.lanternOn = false;
    this.brightness = 1;

    const geo = new THREE.PlaneGeometry(SIZE, SIZE);
    geo.translate(0, SIZE * (0.5 - PIVOT_Y), 0);
    this.geo = geo;
    this.mat = new THREE.MeshBasicMaterial({ map: sheetTexture(skin, 'repos'), alphaTest: 0.45, side: THREE.DoubleSide });
    this.body = new THREE.Mesh(geo, this.mat);
    this.tilt = new THREE.Group(); // légère inclinaison vers la caméra
    this.tilt.add(this.body);
    this.root.add(this.tilt);

    // silhouette visible à travers les obstacles (pour son propre personnage)
    if (xray) {
      this.xmat = new THREE.MeshBasicMaterial({ map: this.mat.map, color: '#2f2a55', transparent: true, opacity: 0.5, alphaTest: 0.45, depthTest: false, depthWrite: false });
      const x = new THREE.Mesh(geo, this.xmat);
      x.renderOrder = 5;
      this.tilt.add(x);
    }

    // ombre portée
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: '#1d1830', transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.06; sh.scale.set(1.1, 0.6, 1);
    this.shadow = sh;
    this.root.add(sh);

    // anneau de couleur (le jour)
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.07;
    this.root.add(this.ring);

    // lanterne en papier
    this.lantern = new THREE.Group();
    const handle = cut(poly([[-0.1, 0.02], [-0.06, 0.12], [0.06, 0.12], [0.1, 0.02], [0.07, 0.02], [0.04, 0.09], [-0.04, 0.09], [-0.07, 0.02]]), '#4e4038', 0.03);
    const frame = cut(roundRect(0.3, 0.4, 0.06), '#5a4a3a', 0.05);
    frame.position.y = -0.2;
    this.flame = new THREE.Mesh(new THREE.ShapeGeometry(roundRect(0.2, 0.28, 0.05)), new THREE.MeshBasicMaterial({ color: '#ffd37a' }));
    this.flame.position.set(0, -0.2, 0.03);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffcf7a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.scale.set(1.8, 1.8, 1); this.glow.position.set(0, -0.2, 0.1);
    this.lantern.add(handle, frame, this.flame, this.glow);
    this.root.add(this.lantern);
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ffcf86', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 }));
    this.pool.rotation.x = -Math.PI / 2; this.pool.position.y = 0.08; this.pool.scale.set(5.6, 3.8, 1);
    this.root.add(this.pool);

    this.label = makeLabel(name, color);
    this.label.position.y = 2.75;
    this.root.add(this.label);

    this.setLantern(false);
    this.setFrame();
  }

  setLantern(on) {
    this.lanternOn = on;
    this.lantern.visible = this.pool.visible = on;
  }

  setDead(on) {
    this.dead = on;
    if (on) { this.setLantern(false); this.ring.visible = false; }
  }

  setGhost(on) {
    if (this.ghost === on) return;
    this.ghost = on;
    this.mat.transparent = on;
    this.mat.opacity = on ? 0.4 : 1;
    this.mat.depthWrite = !on;
    this.mat.needsUpdate = true;
    this.shadow.visible = !on;
  }

  // On ne garde que la planche de repos pour les noms dans l'ancien code
  setCape() {}

  setFrame() {
    const s = SHEETS[this.anim];
    if (this.mat.map !== sheetTexture(this.skin, this.anim)) {
      this.mat.map = sheetTexture(this.skin, this.anim);
      if (this.xmat) this.xmat.map = this.mat.map;
    }
    const u0 = this.frame / s.cols, u1 = (this.frame + 1) / s.cols;
    const v1 = 1 - this.dir / s.rows, v0 = 1 - (this.dir + 1) / s.rows;
    const uv = this.geo.attributes.uv;
    uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
  }

  // elevation : angle de plongée de la caméra (radians)
  animate(dt, t, moving, dir, elevation = 0.85) {
    if (dir != null && dir >= 0 && dir < 8) this.dir = dir;
    const anim = moving ? 'marche' : 'repos';
    if (anim !== this.anim) { this.anim = anim; this.frame = 0; this.frameT = 0; }
    const s = SHEETS[this.anim];
    this.frameT += dt * 1000;
    while (this.frameT > s.dur[this.frame]) { this.frameT -= s.dur[this.frame]; this.frame = (this.frame + 1) % s.cols; }
    if (this.dead && !this.ghost) { this.anim = 'repos'; this.frame = 0; }
    this.setFrame();

    if (this.dead && !this.ghost) {
      // corps couché au sol, comme une découpe tombée
      this.tilt.rotation.set(-Math.PI / 2 + 0.05, 0, 0.4);
      this.tilt.position.y = 0.08;
      return;
    }
    // la découpe se penche un peu vers la caméra pour ne pas paraître écrasée
    this.tilt.rotation.set(-elevation * 0.45, 0, 0);
    this.tilt.position.y = this.ghost ? 0.35 + Math.sin(t * 2) * 0.12 : 0;
    // lanterne tenue du côté où le personnage regarde
    const side = [0.55, 0.62, 0.62, 0.5, -0.5, -0.5, -0.62, -0.62][this.dir];
    const front = [0.25, 0.2, 0.05, -0.15, -0.25, -0.15, 0.05, 0.2][this.dir];
    const bob = moving ? Math.abs(Math.sin(t * 10)) * 0.05 : 0;
    this.lantern.position.set(side, 1.05 + bob, front);
    this.lantern.rotation.z = Math.sin(t * (moving ? 9 : 2)) * (moving ? 0.18 : 0.05);
    this.pool.position.x = side * 0.9;
    const fl = 0.85 + Math.sin(t * 17) * 0.06 + Math.sin(t * 31) * 0.05;
    this.glow.material.opacity = fl;
    this.pool.material.opacity = 0.5 * fl;
    this.mat.color.setScalar(this.brightness);
  }

  lanternWorld(v) { return this.flame.getWorldPosition(v); }
}

function makeLabel(name, color) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = '600 44px "Fredoka", "Trebuchet MS", sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(name).width) + 50;
  c.width = w; c.height = 72;
  g.font = font;
  g.fillStyle = color;
  g.beginPath(); g.roundRect(3, 6, w - 6, 60, 30); g.fill();
  g.lineWidth = 4; g.strokeStyle = '#fffaf0'; g.stroke();
  g.fillStyle = '#3b2f3a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, w / 2, 38);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set((w / 72) * 0.45, 0.45, 1);
  sp.renderOrder = 10;
  return sp;
}
