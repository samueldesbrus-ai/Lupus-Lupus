// Personnage en papier découpé, monté comme une marionnette (tête, corps, bras, jambes articulés).
// D'après le croquis : profil, grosse tête ronde, grand œil, bras tendu qui porte la lanterne.
import * as THREE from 'three';
import { cut, poly, blob, circle, roundRect, glowTexture, mat } from './paper.js';

const SKIN = '#f3c9a8', SKIN_D = '#e8b394', PANTS = '#8c7aa3', PANTS_D = '#77698f', SHOE = '#5b4a4f';
const CAPE = '#4b4670', CAPE_D = '#3e3a5f';
const HAIRS = ['#8a5a44', '#c7834f', '#4a3b3a', '#e3b867', '#6d4b6b', '#a35d4a'];

const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

function limb(len, w, color) {
  return cut(poly([[-w / 2, 0], [w / 2, 0], [w / 2 * 0.9, -len], [-w / 2 * 0.9, -len]]), color, 0.04);
}

export class Figurine {
  constructor(color, name, seed = 0) {
    this.color = color;
    this.root = new THREE.Group();     // position au sol
    this.puppet = new THREE.Group();   // la marionnette (plan face caméra)
    this.root.add(this.puppet);
    this.f = 1; this.face = 1; this.walk = 0; this.speed = 0;
    this.swing = 0; this.swingV = 0; this.lastX = 0;
    this.dead = false; this.fall = 0; this.cape = false; this.lanternOn = false;
    const P = this.puppet;
    const sleeve = shade(color, 0.86);

    // jambes (pivot à la hanche)
    const mkLeg = (col, z) => {
      const piv = new THREE.Group(); piv.position.set(0, 0.86, z);
      const leg = limb(0.78, 0.17, col);
      const foot = cut(blob(0.16, 0.08, 0.05, 12, 1), SHOE, 0.045);
      foot.position.set(0.07, -0.8, 0);
      piv.add(leg, foot);
      P.add(piv);
      return piv;
    };
    this.legB = mkLeg(PANTS_D, -0.06);
    this.legF = mkLeg(PANTS, 0.06);

    // bras arrière
    this.armB = new THREE.Group(); this.armB.position.set(-0.06, 1.45, -0.09);
    this.armBDay = limb(0.72, 0.13, shade(color, 0.72));
    this.armBCape = limb(0.72, 0.13, CAPE_D);
    const handB = cut(circle(0.08), SKIN_D, 0.04); handB.position.y = -0.74;
    this.armB.add(this.armBDay, this.armBCape, handB);
    P.add(this.armB);

    // buste (tunique rayée, collage)
    this.body = new THREE.Group();
    const tunic = cut(poly([[-0.31, 0.78], [0.31, 0.78], [0.25, 1.56], [-0.27, 1.56]]), color, 0.05);
    this.body.add(tunic);
    for (const x of [-0.14, 0.02, 0.17]) {
      const s = cut(poly([[x - 0.035, 0.82], [x + 0.035, 0.82], [x + 0.03, 1.5], [x - 0.03, 1.5]]), shade(color, 0.8), 0.02, { shadow: false });
      s.position.z = 0.035;
      this.body.add(s);
    }
    const belt = cut(poly([[-0.3, 0.9], [0.3, 0.9], [0.3, 0.99], [-0.3, 0.99]]), '#8a6a52', 0.02, { shadow: false });
    belt.position.z = 0.045;
    this.body.add(belt);
    // cape de nuit (identique pour tous)
    this.capeMesh = cut(poly([[-0.5, 0.42], [0.42, 0.5], [0.34, 1.2], [0.22, 1.6], [-0.18, 1.66], [-0.36, 1.3]]), CAPE, 0.05);
    this.capeMesh.position.z = 0.06;
    this.body.add(this.capeMesh);
    P.add(this.body);

    // tête
    this.head = new THREE.Group(); this.head.position.set(0.02, 1.55, 0.02);
    const skull = cut(circle(0.44, 0, 0.5), SKIN, 0.05);
    const nose = cut(blob(0.11, 0.09, 0.1, 10, 2), SKIN, 0.04);
    nose.position.set(0.44, 0.45, 0.01);
    const hs = new THREE.Shape();
    hs.moveTo(-0.02, 0.62);
    hs.absarc(0, 0.5, 0.47, 1.25, 3.75, false);
    hs.quadraticCurveTo(-0.15, 0.4, -0.02, 0.62);
    this.hair = cut(hs, HAIRS[seed % HAIRS.length], 0.03);
    this.hair.position.z = 0.03;
    const hood = new THREE.Shape();
    hood.moveTo(0.1, 1.02);
    hood.absarc(0, 0.5, 0.56, 1.35, 4.4, false);
    hood.quadraticCurveTo(-0.05, 0.3, 0.1, 1.02);
    this.hood = cut(hood, CAPE, 0.04);
    this.hood.position.z = 0.04;
    const ear = cut(circle(0.09), SKIN_D, 0.02); ear.position.set(-0.06, 0.46, 0.045);
    this.eyeW = cut(blob(0.13, 0.11, 0.04, 12, 3), '#ffffff', 0.02, { shadow: false });
    this.eyeW.position.set(0.2, 0.56, 0.04);
    this.pupil = cut(circle(0.055), '#2a2530', 0.02, { shadow: false });
    this.pupil.position.set(0.24, 0.55, 0.055);
    this.dx = new THREE.Group();
    for (const r of [0.7, -0.7]) {
      const b = cut(poly([[-0.08, -0.018], [0.08, -0.018], [0.08, 0.018], [-0.08, 0.018]]), '#2a2530', 0.02, { shadow: false });
      b.rotation.z = r; this.dx.add(b);
    }
    this.dx.position.set(0.21, 0.56, 0.06); this.dx.visible = false;
    const cheek = cut(circle(0.065), '#f2a3a0', 0.02, { shadow: false }); cheek.position.set(0.22, 0.36, 0.04);
    this.head.add(skull, nose, this.hair, this.hood, ear, this.eyeW, this.pupil, this.dx, cheek);
    P.add(this.head);

    // bras avant (porte la lanterne)
    this.armF = new THREE.Group(); this.armF.position.set(0.06, 1.46, 0.09);
    this.armFDay = limb(0.74, 0.13, sleeve);
    this.armFCape = limb(0.74, 0.13, CAPE_D);
    const handF = cut(circle(0.085), SKIN, 0.04); handF.position.y = -0.76;
    this.armF.add(this.armFDay, this.armFCape, handF);
    this.lantern = new THREE.Group(); this.lantern.position.y = -0.78;
    const handle = cut(poly([[-0.1, -0.1], [-0.06, 0], [0.06, 0], [0.1, -0.1], [0.07, -0.1], [0.04, -0.03], [-0.04, -0.03], [-0.07, -0.1]]), '#4e4038', 0.03);
    const frame = cut(roundRect(0.3, 0.38, 0.06), '#5a4a3a', 0.05);
    frame.position.y = -0.31;
    this.flame = new THREE.Mesh(new THREE.ShapeGeometry(roundRect(0.2, 0.27, 0.05)), new THREE.MeshBasicMaterial({ color: '#ffd37a' }));
    this.flame.position.set(0, -0.31, 0.03);
    const cap = cut(poly([[-0.18, -0.12], [0.18, -0.12], [0.1, -0.02], [-0.1, -0.02]]), '#5a4a3a', 0.05);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffcf7a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    this.glow.scale.set(1.7, 1.7, 1); this.glow.position.set(0, -0.31, 0.1);
    this.lantern.add(handle, frame, this.flame, cap, this.glow);
    this.armF.add(this.lantern);
    P.add(this.armF);

    // tache de lumière ovale au sol (croquis)
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ffcf86', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55, fog: false }));
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = 0.07;
    this.pool.scale.set(5.2, 3.6, 1);
    this.root.add(this.pool);

    // anneau de couleur au sol (le jour)
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.66, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.08;
    this.root.add(this.ring);

    // nom
    this.label = makeLabel(name, color);
    this.label.position.y = 3.05;
    this.root.add(this.label);

    this.puppet.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.setCape(false);
    this.setLantern(false);
  }

  setCape(on) {
    this.cape = on;
    this.capeMesh.visible = this.hood.visible = this.armFCape.visible = this.armBCape.visible = on;
    this.hair.visible = this.armFDay.visible = this.armBDay.visible = !on;
  }

  setLantern(on) {
    this.lanternOn = on;
    this.lantern.visible = on;
    this.pool.visible = on;
  }

  setDead(on) {
    this.dead = on;
    this.pupil.visible = !on; this.dx.visible = on;
    if (on) this.setLantern(false);
  }

  setGhost(on) {
    if (this.ghost === on) return;
    this.ghost = on;
    if (!this.origMats) { this.origMats = new Map(); this.puppet.traverse((o) => { if (o.isMesh) this.origMats.set(o, o.material); }); }
    const gm = new THREE.MeshBasicMaterial({ color: '#e9ecff', transparent: true, opacity: 0.38, depthWrite: false });
    this.puppet.traverse((o) => { if (o.isMesh) { o.material = on ? gm : this.origMats.get(o); o.castShadow = !on; } });
  }

  // moving : 0/1, f : sens de marche (-1 gauche, 1 droite)
  animate(dt, t, moving, f) {
    this.f = f || this.f;
    // demi-tour comme une carte qu'on retourne
    this.face += (this.f - this.face) * Math.min(1, dt * 12);
    this.puppet.scale.x = Math.abs(this.face) < 0.08 ? 0.08 * Math.sign(this.face || 1) : this.face;
    this.speed += ((moving ? 1 : 0) - this.speed) * Math.min(1, dt * 8);
    this.walk += dt * 9 * this.speed;
    const s = Math.sin(this.walk), sp = this.speed;

    if (this.dead) {
      this.fall = Math.min(1, this.fall + dt * 2.5);
      this.puppet.rotation.z = (Math.PI / 2) * this.fall * (this.ghost ? 0 : 1);
      this.puppet.position.y = this.ghost ? 0.4 + Math.sin(t * 2) * 0.15 : 0.2 * this.fall;
      this.puppet.position.x = this.ghost ? 0 : 0.9 * this.fall;
      if (this.ghost) this.puppet.rotation.z = Math.sin(t * 1.5) * 0.08;
      this.legF.rotation.z = this.legB.rotation.z = 0;
      return;
    }
    this.puppet.rotation.z = Math.sin(this.walk * 0.5) * 0.04 * sp;
    this.puppet.position.set(0, Math.abs(Math.cos(this.walk)) * 0.09 * sp + Math.sin(t * 2.2) * 0.008, 0);
    this.legF.rotation.z = s * 0.55 * sp;
    this.legB.rotation.z = -s * 0.55 * sp;
    this.head.rotation.z = Math.sin(this.walk + 0.6) * 0.05 * sp + Math.sin(t * 1.7) * 0.02;
    this.armB.rotation.z = s * 0.45 * sp;
    // balancier de la lanterne : réagit aux changements de vitesse
    const target = this.lanternOn ? 1.7 : -s * 0.45 * sp;
    this.armF.rotation.z += (target - this.armF.rotation.z) * Math.min(1, dt * 10);
    const acc = (this.speed - (this.lastSpeed || 0)) / Math.max(dt, 1e-3);
    this.lastSpeed = this.speed;
    this.swingV += (-this.swing * 40 - this.swingV * 3.2 + acc * 0.25) * dt;
    this.swing += this.swingV * dt;
    this.lantern.rotation.z = -this.armF.rotation.z + this.swing + Math.sin(this.walk) * 0.12 * sp;
    if (this.cape) this.capeMesh.rotation.z = -Math.abs(s) * 0.05 * sp;
    // flamme qui vacille
    const fl = 0.85 + Math.sin(t * 17) * 0.06 + Math.sin(t * 31) * 0.05;
    this.glow.material.opacity = fl;
    this.pool.material.opacity = 0.5 * fl;
    this.pool.position.x = this.face * 0.75;
  }

  // position de la lanterne dans le monde (pour la lumière)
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
  sp.scale.set((w / 72) * 0.5, 0.5, 1);
  sp.renderOrder = 10;
  return sp;
}
