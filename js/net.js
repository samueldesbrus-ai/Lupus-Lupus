// Réseau : l'hôte arbitre la partie, les autres joueurs lui envoient leurs actions.
// Deux transports : PeerJS (en ligne) ou BroadcastChannel (?local=1, test à plusieurs onglets).

const PREFIX = 'lupuslupus-';
const rid = () => Math.random().toString(36).slice(2, 10);

export class Net {
  constructor() {
    this.isHost = false;
    this.id = null;
    this.code = null;
    this.local = new URLSearchParams(location.search).has('local');
    this.onHost = () => {};      // (fromId, msg) : messages reçus par l'hôte
    this.onClient = () => {};    // (msg) : messages reçus par un joueur
    this.onLeave = () => {};     // (id) : un joueur part (hôte)
    this.onHostLost = () => {};  // l'hôte a disparu (joueur)
    this.conns = new Map();
  }

  static makeCode() {
    const L = 'ABCDEFGHJKMNPQRSTUVWXYZ';
    let c = '';
    for (let i = 0; i < 4; i++) c += L[Math.floor(Math.random() * L.length)];
    return c;
  }

  // ---------- Création / connexion ----------
  host(code) {
    this.isHost = true;
    this.code = code;
    if (this.local) return this._localOpen(rid());
    return new Promise((resolve, reject) => {
      const peer = new Peer(PREFIX + code);
      this.peer = peer;
      peer.on('open', (id) => { this.id = id; resolve(id); });
      peer.on('error', (e) => reject(e));
      peer.on('connection', (conn) => {
        conn.on('open', () => this.conns.set(conn.peer, conn));
        conn.on('data', (d) => this.onHost(conn.peer, d));
        conn.on('close', () => { this.conns.delete(conn.peer); this.onLeave(conn.peer); });
        conn.on('error', () => { this.conns.delete(conn.peer); this.onLeave(conn.peer); });
      });
    });
  }

  join(code) {
    this.code = code;
    if (this.local) return this._localOpen(rid());
    return new Promise((resolve, reject) => {
      const peer = new Peer();
      this.peer = peer;
      peer.on('error', (e) => reject(e));
      peer.on('open', (id) => {
        this.id = id;
        const conn = peer.connect(PREFIX + code, { reliable: true });
        this.hostConn = conn;
        const t = setTimeout(() => reject(new Error('Salle introuvable')), 8000);
        conn.on('open', () => { clearTimeout(t); resolve(id); });
        conn.on('data', (d) => this.onClient(d));
        conn.on('close', () => this.onHostLost());
        conn.on('error', () => this.onHostLost());
      });
    });
  }

  // Partie de test seul : aucun réseau, tout reste dans la page.
  solo() {
    this.isHost = true;
    this.soloMode = true;
    this.code = 'TEST';
    this.id = rid();
    return Promise.resolve(this.id);
  }

  // ---------- Envois ----------
  toHost(msg) {
    if (this.isHost) { queueMicrotask(() => this.onHost(this.id, msg)); return; }
    if (this.local) return this._post('host', msg);
    if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  }

  toAll(msg) { // hôte uniquement
    queueMicrotask(() => this.onClient(msg));
    if (this.soloMode) return;
    if (this.local) return this._post('*', msg);
    for (const c of this.conns.values()) if (c.open) c.send(msg);
  }

  toOne(id, msg) { // hôte uniquement
    if (id === this.id) { queueMicrotask(() => this.onClient(msg)); return; }
    if (this.soloMode) return;
    if (this.local) return this._post(id, msg);
    const c = this.conns.get(id);
    if (c && c.open) c.send(msg);
  }

  // ---------- Transport local (onglets du même navigateur) ----------
  _localOpen(id) {
    this.id = id;
    this.bc = new BroadcastChannel(PREFIX + this.code);
    this.bc.onmessage = (e) => {
      const { from, to, msg } = e.data;
      if (this.isHost && to === 'host') {
        if (msg && msg.t === 'bye') return this.onLeave(from);
        this.onHost(from, msg);
      } else if (!this.isHost && (to === '*' || to === this.id)) {
        if (msg && msg.t === 'hostbye') return this.onHostLost();
        this.onClient(msg);
      }
    };
    addEventListener('beforeunload', () => {
      this._post(this.isHost ? '*' : 'host', { t: this.isHost ? 'hostbye' : 'bye' });
    });
    return Promise.resolve(id);
  }

  _post(to, msg) { this.bc.postMessage({ from: this.id, to, msg }); }
}
