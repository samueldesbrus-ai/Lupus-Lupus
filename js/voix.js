// Vocal de proximité.
//
// Principe : chaque joueur est relié en direct (WebRTC, pair à pair) aux autres joueurs qui ont activé le vocal.
// C'est L'ÉMETTEUR qui règle, pour chaque auditeur, le volume de sa propre voix selon les règles du jeu
// (distance, maison, nuit, meute, conseil, fantômes). L'auditeur se contente de jouer le son reçu.
// Avantages : pas de traitement audio côté réception (fragile sur iPhone), et quand le volume tombe à zéro
// on n'envoie plus rien du tout (pas de son volé en trafiquant son navigateur, moins de batterie et de données).
//
// La signalisation (offres, réponses, candidats ICE) passe par le réseau du jeu : { t: 'rtc', to, d }.

const MAX_PEERS = 11;
// Objets WebRTC -> objets simples (PeerJS ne sait pas sérialiser les objets du navigateur)
const plain = (d) => ({ type: d.type, sdp: d.sdp });

export class Voix {
  constructor({ send, iceServers }) {
    this.send = send;                 // (to, data) : envoie un message de signalisation ('*' = tout le monde)
    this.iceServers = iceServers;     // async () => [...]
    this.me = null;
    this.on = false;                  // vocal activé (micro autorisé)
    this.muted = false;               // micro coupé par le joueur
    this.peers = new Map();           // id -> { pc, tx, gain, dest, el, level, want }
    this.onChange = () => {};         // rafraîchir l'interface
  }

  // ---------- Activation (doit venir d'un geste du joueur : iPhone) ----------
  async enable(myId) {
    if (this.on) return true;
    this.me = myId;
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) {
      console.warn('[voix] micro refusé', e);
      return false;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
    this.src = this.ctx.createMediaStreamSource(this.mic);
    // niveau de ma propre voix (indicateur « je parle »)
    this.ana = this.ctx.createAnalyser();
    this.ana.fftSize = 512;
    this.src.connect(this.ana);
    this.buf = new Uint8Array(this.ana.fftSize);
    this.ice = await this.iceServers().catch(() => [{ urls: 'stun:stun.l.google.com:19302' }]);
    this.on = true;
    this.send('*', { k: 'hello' });   // « je suis là » : les autres répondent et on se relie
    this.onChange();
    return true;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.mic) for (const t of this.mic.getAudioTracks()) t.enabled = !this.muted;
    this.onChange();
  }

  disable() {
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.mic?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.on = false;
    this.onChange();
  }

  // ---------- Signalisation ----------
  async signal(from, d) {
    if (!this.on || from === this.me) return;
    if (d.k === 'hello') {                       // un joueur vient d'activer son vocal
      if (!this.peers.has(from)) this.send(from, { k: 'hello-back' });
      if (this.me < from) this.connect(from);    // le plus petit identifiant lance l'appel (pas de collision)
      return;
    }
    if (d.k === 'hello-back') { if (this.me < from) this.connect(from); return; }
    if (d.k === 'bye') { this.drop(from); return; }
    let p = this.peers.get(from);
    if (d.k === 'offer') {
      if (!p) p = this.make(from);
      await p.pc.setRemoteDescription(d.sdp);
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      this.send(from, { k: 'answer', sdp: plain(p.pc.localDescription) });
      for (const c of p.pending.splice(0)) p.pc.addIceCandidate(c).catch(() => {});
      return;
    }
    if (!p) return;
    if (d.k === 'answer') {
      await p.pc.setRemoteDescription(d.sdp).catch((e) => console.warn('[voix] answer', e));
      for (const c of p.pending.splice(0)) p.pc.addIceCandidate(c).catch(() => {});
    } else if (d.k === 'ice') {
      if (p.pc.remoteDescription) p.pc.addIceCandidate(d.c).catch(() => {});
      else p.pending.push(d.c);
    }
  }

  async connect(id) {
    if (this.peers.has(id) || this.peers.size >= MAX_PEERS) return;
    const p = this.make(id);
    await p.pc.setLocalDescription(await p.pc.createOffer());
    this.send(id, { k: 'offer', sdp: plain(p.pc.localDescription) });
  }

  make(id) {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    // Ma voix pour CET auditeur : micro -> volume propre à cet auditeur -> piste envoyée
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const dest = this.ctx.createMediaStreamDestination();
    this.src.connect(gain).connect(dest);
    const tx = pc.addTransceiver('audio', { direction: 'sendrecv' });
    const el = new Audio();
    el.autoplay = true;
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    const p = { id, pc, tx, gain, dest, el, track: dest.stream.getAudioTracks()[0], sending: false, level: 0, pending: [], g: 0 };
    pc.onicecandidate = (e) => { if (e.candidate) this.send(id, { k: 'ice', c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      el.srcObject = e.streams[0] || new MediaStream([e.track]);
      el.play().catch(() => { this.needTap = true; this.onChange(); });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') { this.drop(id); if (this.me < id) setTimeout(() => this.connect(id), 1500); }
      this.onChange();
    };
    this.peers.set(id, p);
    this.onChange();
    return p;
  }

  drop(id) {
    const p = this.peers.get(id);
    if (!p) return;
    try { p.pc.close(); } catch {}
    try { p.gain.disconnect(); } catch {}
    p.el.srcObject = null;
    this.peers.delete(id);
    this.onChange();
  }

  // Un joueur est parti du jeu : on coupe proprement.
  forget(id) { this.drop(id); }

  // Débloque la lecture si le navigateur l'a refusée (il faut un geste du joueur).
  unlock() {
    this.needTap = false;
    this.ctx?.resume().catch(() => {});
    for (const p of this.peers.values()) p.el.play().catch(() => {});
    this.onChange();
  }

  // ---------- Règles d'écoute, appliquées ~10 fois par seconde ----------
  // gains : Map(id auditeur -> volume 0..1) calculé par le jeu (voir hearing() dans main.js)
  apply(gains) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    for (const p of this.peers.values()) {
      const g = this.muted ? 0 : Math.max(0, Math.min(1, gains.get(p.id) || 0));
      if (Math.abs(g - p.g) > 0.01) { p.gain.gain.setTargetAtTime(g, t, 0.12); p.g = g; }
      // volume nul depuis un moment : on n'envoie plus rien (et on reprend dès que l'auditeur se rapproche)
      const want = g > 0.001;
      if (want !== p.sending) {
        p.sending = want;
        clearTimeout(p.stopT);
        if (want) p.tx.sender.replaceTrack(p.track).catch(() => {});
        else p.stopT = setTimeout(() => { if (!p.sending) p.tx.sender.replaceTrack(null).catch(() => {}); }, 400);
      }
    }
  }

  // ---------- Qui parle ? ----------
  myLevel() {
    if (!this.on || this.muted) return 0;
    this.ana.getByteTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i += 4) { const v = (this.buf[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / (this.buf.length / 4));
  }

  // Niveau de la voix reçue de chaque joueur (0 si on ne l'entend pas) — mis à jour en tâche de fond
  levels() {
    const now = performance.now();
    if (!this._lvT || now - this._lvT > 250) {
      this._lvT = now;
      for (const p of this.peers.values()) {
        p.pc.getStats().then((st) => {
          // énergie reçue depuis la dernière mesure (plus fiable qu'un niveau instantané)
          st.forEach((r) => {
            if (r.type !== 'inbound-rtp' || r.kind !== 'audio') return;
            const E = r.totalAudioEnergy || 0, D = r.totalSamplesDuration || 0;
            if (p.lastD !== undefined && D > p.lastD) p.level = Math.sqrt(Math.max(0, E - p.lastE) / (D - p.lastD));
            else if (r.audioLevel !== undefined && p.lastD === undefined) p.level = r.audioLevel;
            p.lastE = E; p.lastD = D;
          });
        }).catch(() => {});
      }
    }
    const out = new Map();
    for (const p of this.peers.values()) out.set(p.id, p.level || 0);
    return out;
  }

  connectedCount() { let n = 0; for (const p of this.peers.values()) if (p.pc.connectionState === 'connected') n++; return n; }
}

// ---------- Règles du vocal de proximité ----------
// Volume auquel l'auditeur L entend l'émetteur E (calculé chez E). Tout est symétrique sauf la meute et les fantômes.
export const PORTEE = {
  jour: [230, 560],   // pleine voix jusqu'à 230 px, plus rien au-delà de 560
  nuit: [120, 300],   // la nuit on chuchote
};

export function hearing(E, L, ctx) {
  // ctx : { phase, alliesOfMe: Set, meWolf }
  const ph = ctx.phase;
  if (!E || !L) return 0;
  if (ph === 'lobby' || ph === 'fin' || ph === 'home') return 1;              // salon et fin : tout le monde ensemble
  if (!E.alive) return L.alive ? 0 : 1;                                       // les fantômes ne parlent qu'aux fantômes
  if (ph.startsWith('reunion') || ph === 'chasseur') return 1;                 // conseil : tout le monde entend tout le monde
  // village (pioche, jour, nuit)
  if (ph === 'nuit' && ctx.meWolf && ctx.alliesOfMe.has(L.id) && L.alive) return 1; // la meute s'entend partout, la nuit
  if (E.inH || L.inH) return E.inH && L.inH && E.house === L.house ? 1 : 0;   // chez soi : seulement entre colocataires
  const [r0, r1] = ph === 'nuit' ? PORTEE.nuit : PORTEE.jour;
  const d = Math.hypot(E.x - L.x, E.z - L.z);
  if (d <= r0) return 1;
  if (d >= r1) return 0;
  const k = 1 - (d - r0) / (r1 - r0);
  return k * k;                                                                // décroissance douce
}
