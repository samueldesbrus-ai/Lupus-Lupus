// Réseau : l'hôte arbitre la partie, les autres joueurs lui envoient leurs actions.
// Deux transports : PeerJS (en ligne) ou BroadcastChannel (?local=1, test à plusieurs onglets).
//
// Robustesse sur téléphone (on quitte l'appli pour WhatsApp, l'écran se verrouille…) :
// - chaque joueur garde le même identifiant réseau pour une salle donnée (clé stockée sur l'appareil),
//   donc en revenant il retrouve SA place, son villageois et son rôle ;
// - un battement de cœur toutes les 2 s détecte les connexions mortes en silence ;
// - le joueur se reconnecte tout seul pendant 2 minutes, l'hôte se réinscrit au serveur s'il l'a perdu.

import { SERVEUR } from './config.js?v=20261204144643';

const PREFIX = 'lupuslupus-';
const PEERJS_TURN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }];
const HB = 2000;          // battement de cœur
const DEAD_CLIENT = 9000; // plus rien de l'hôte depuis 9 s : on se reconnecte
const DEAD_HOST = 12000;  // plus rien d'un joueur depuis 12 s : on le considère parti (avec délai de grâce côté Host)
const RETRY_FOR = 120000; // durée max de reconnexion d'un joueur
const rid = () => Math.random().toString(36).slice(2, 10);

function deviceKey() {
  try {
    let k = localStorage.getItem('mala-key');
    if (!k) { k = rid() + rid(); localStorage.setItem('mala-key', k); }
    return k.replace(/[^a-z0-9]/gi, '').slice(0, 16);
  } catch { return rid(); }
}

function peerOptions() {
  // ?peer=hote:port pour tester avec un serveur PeerJS local ; sinon le serveur public PeerJS
  // (avec ses serveurs TURN, utiles quand un joueur est en 4G/5G).
  const q = new URLSearchParams(location.search).get('peer');
  if (!q) return { debug: 0 };
  const [host, port] = q.split(':');
  return { host, port: +port || 9000, path: '/', secure: false, debug: 0, config: { iceServers: [] } };
}

export class Net {
  constructor() {
    this.isHost = false;
    this.id = null;
    this.code = null;
    const q = new URLSearchParams(location.search);
    this.local = q.has('local');
    // Serveur de parties (Cloudflare) : ?serveur=hote:port pour un test local, sinon config.js
    // servi par le serveur de parties lui-même (…workers.dev) : on lui parle directement
    const srv = q.get('serveur') || (this.local || q.has('peer') ? '' : (SERVEUR || (/\.workers\.dev$/.test(location.hostname) ? location.host : '')));
    this.server = srv ? (/^(localhost|127\.|\[::1\])/.test(srv) ? 'http://' : 'https://') + srv.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
    this.onHost = () => {};          // (fromId, msg) : messages reçus par l'hôte
    this.onClient = () => {};        // (msg) : messages reçus par un joueur
    this.onLeave = () => {};         // (id) : un joueur a perdu la connexion (hôte)
    this.onHostLost = () => {};      // reconnexion impossible (joueur)
    this.onReconnecting = () => {};  // (bool) : reconnexion en cours / rétablie (joueur)
    this.onReconnected = () => {};   // la connexion à l'hôte est revenue (joueur)
    this.onStatus = () => {};        // (texte) : où en est la tentative de connexion
    this.conns = new Map();
    this.seen = new Map();           // id -> dernier message reçu (hôte)
  }

  static makeCode() {
    const L = 'ABCDEFGHJKMNPQRSTUVWXYZ';
    let c = '';
    for (let i = 0; i < 4; i++) c += L[Math.floor(Math.random() * L.length)];
    return c;
  }

  // Serveurs ICE pour le vocal (relais TURN quand le pair à pair direct est impossible, ex. en 4G)
  async iceServers() {
    if (new URLSearchParams(location.search).has('peer')) return [];          // test local sans internet
    if (this.server) {
      try {
        const r = await fetch(`${this.server}/turn?salle=${encodeURIComponent(this.code || '')}&id=${encodeURIComponent(this.id || '')}`);
        if (r.ok) { const j = await r.json(); if (j.iceServers) return j.iceServers; }
      } catch {}
    }
    return PEERJS_TURN;
  }

  // ---------- Serveur de parties (WebSocket) ----------
  // Le serveur fait tourner la partie : personne n'a besoin de garder son téléphone allumé pour les autres.
  create(code) { this.code = code; return this._ws('create'); }

  _ws(mode, timeout = 12000) {
    return new Promise((resolve, reject) => {
      const key = deviceKey();
      this.id = 'j' + key;
      const url = this.server.replace(/^http/, 'ws') + '/salle/' + this.code + '?mode=' + mode + '&id=' + this.id;
      const ws = new WebSocket(url);
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; try { ws.close(); } catch {} reject(new Error('Salle introuvable')); } }, timeout);
      ws.onopen = () => {};
      ws.onmessage = (e) => {
        let d; try { d = JSON.parse(e.data); } catch { return; }
        this.lastFromHost = Date.now();
        if (d.t === '_ok') { if (!done) { done = true; clearTimeout(t); this.sock = ws; resolve(this.id); } return; }
        if (d.t === '_err') { if (!done) { done = true; clearTimeout(t); const er = new Error(d.why); er.type = d.why; reject(er); } return; }
        if (d.t === '_hb') return;
        this.onClient(d);
      };
      ws.onclose = () => {
        if (!done) { done = true; clearTimeout(t); reject(new Error('Salle introuvable')); return; }
        if (ws === this.sock && !this.leaving) this._lost();
      };
      if (!this._hbws) {
        this._hbws = setInterval(() => {
          if (this.sock && this.sock.readyState === 1) this.sock.send('{"t":"_hb"}');
          if (!this.reconnecting && this.sock && Date.now() - (this.lastFromHost || 0) > DEAD_CLIENT) { try { this.sock.close(); } catch {} this._lost(); }
        }, 3000);
        addEventListener('pagehide', () => { this.leaving = true; });
        addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && this.sock && this.sock.readyState !== 1) this._lost(); });
      }
    });
  }

  // ---------- Hôte ----------
  host(code) {
    this.isHost = true;
    this.code = code;
    if (this.local) return this._localOpen(rid());
    return new Promise((resolve, reject) => {
      const peer = new Peer(PREFIX + code, peerOptions());
      this.peer = peer;
      let opened = false;
      peer.on('open', (id) => { opened = true; this.id = id; resolve(id); });
      peer.on('error', (e) => {
        if (!opened) { peer.destroy(); reject(e); return; }
        console.warn('[net] erreur hôte', e.type);
      });
      // Le serveur de mise en relation a été perdu (appli en arrière-plan…) : on se réinscrit,
      // sinon plus personne ne peut rejoindre la salle. Les joueurs déjà connectés ne sont pas touchés.
      peer.on('disconnected', () => this._hostReregister());
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          const old = this.conns.get(conn.peer);
          if (old && old !== conn) { old._replaced = true; try { old.close(); } catch {} }
          this.conns.set(conn.peer, conn);
          this.seen.set(conn.peer, Date.now());
        });
        conn.on('data', (d) => {
          this.seen.set(conn.peer, Date.now());
          if (d && d.t === '_hb') return;
          this.onHost(conn.peer, d);
        });
        const gone = () => {
          if (conn._replaced || this.conns.get(conn.peer) !== conn) return;
          this.conns.delete(conn.peer);
          this.onLeave(conn.peer);
        };
        conn.on('close', gone);
        conn.on('error', gone);
      });
      addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this._hostReregister(); });
      this._hb = setInterval(() => {
        const now = Date.now();
        for (const [id, c] of this.conns) {
          if (now - (this.seen.get(id) || now) > DEAD_HOST) { this.conns.delete(id); try { c.close(); } catch {} this.onLeave(id); continue; }
          if (c.open) c.send({ t: '_hb' });
        }
      }, HB);
    });
  }

  _hostReregister() {
    const p = this.peer;
    if (!p || p.destroyed || !p.disconnected || this._rereg) return;
    this._rereg = true;
    setTimeout(() => { this._rereg = false; try { if (p.disconnected && !p.destroyed) p.reconnect(); } catch {} }, 600);
  }

  // ---------- Joueur ----------
  join(code) {
    this.code = code;
    if (this.local) return this._localOpen(rid());
    if (this.server) return this._ws('join');
    return new Promise((resolve, reject) => {
      const myId = PREFIX + code + '-' + deviceKey();
      let tries = 0;
      const open = () => {
        const peer = new Peer(myId, peerOptions());
        this.peer = peer;
        let opened = false;
        peer.on('error', (e) => {
          // Notre ancien identifiant est encore réservé (reconnexion juste après une coupure) : on réessaie.
          if (!opened && e.type === 'unavailable-id' && tries++ < 6) { peer.destroy(); setTimeout(open, 2500); return; }
          if (!opened) { peer.destroy(); reject(e); return; }
          if (e.type === 'peer-unavailable' && this._joining) { this._joining(false, 'peer-unavailable'); return; }
          console.warn('[net] erreur joueur', e.type);
        });
        peer.on('disconnected', () => { if (!this.leaving) setTimeout(() => { try { if (peer.disconnected && !peer.destroyed) peer.reconnect(); } catch {} }, 600); });
        peer.on('open', (id) => {
          if (opened) return;  // ré-inscription après une coupure : même identifiant
          opened = true;
          this.id = id;
          // On insiste ~30 s : l'hôte est peut-être juste parti envoyer le code sur WhatsApp.
          const until = Date.now() + 30000;
          const attempt = (n) => this._connect(9000).then(() => resolve(id), (e) => {
            if (Date.now() < until) {
              this.onStatus(e.type === 'peer-unavailable'
                ? "L'hôte ne répond pas encore… (il doit avoir le jeu ouvert à l'écran). Nouvel essai…"
                : 'Connexion difficile, nouvel essai…');
              setTimeout(() => attempt(n + 1), 2500);
            } else reject(e);
          });
          attempt(1);
        });
      };
      open();
      addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.hostConn && !this.hostConn.open) this._lost();
        else if (document.visibilityState === 'visible') this._checkAlive();
      });
      addEventListener('pagehide', () => { this.leaving = true; });
    });
  }

  // Ouvre la connexion vers l'hôte ; échoue si l'hôte ne répond pas dans le délai.
  _connect(timeout) {
    return new Promise((resolve, reject) => {
      const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
      let done = false;
      const fail = (type) => { const e = new Error(type); e.type = type; return e; };
      const finish = (ok, err) => { if (done) return; done = true; this._joining = null; clearTimeout(t); ok ? resolve() : reject(err || fail('timeout')); };
      this._joining = (ok, type) => finish(ok, type ? fail(type) : null);
      const t = setTimeout(() => { try { conn.close(); } catch {} finish(false, fail('timeout')); }, timeout);
      conn.on('open', () => {
        if (this.hostConn && this.hostConn !== conn) { this.hostConn._replaced = true; try { this.hostConn.close(); } catch {} }
        this.hostConn = conn;
        this.lastFromHost = Date.now();
        finish(true);
      });
      conn.on('data', (d) => {
        if (conn !== this.hostConn) return;
        this.lastFromHost = Date.now();
        if (d && d.t === '_hb') return;
        this.onClient(d);
      });
      const gone = () => { if (conn === this.hostConn && !conn._replaced) this._lost(); };
      conn.on('close', gone);
      conn.on('error', gone);
      if (!this._hb) {
        this._hb = setInterval(() => {
          if (this.hostConn && this.hostConn.open) this.hostConn.send({ t: '_hb' });
          this._checkAlive();
        }, HB);
      }
    });
  }

  _checkAlive() {
    if (!this.reconnecting && this.hostConn && Date.now() - (this.lastFromHost || 0) > DEAD_CLIENT) this._lost();
  }

  // Connexion à l'hôte perdue : on réessaie pendant RETRY_FOR, puis on abandonne.
  async _lost() {
    if (this.reconnecting || this.leaving) return;
    this.reconnecting = true;
    this.onReconnecting(true);
    const until = Date.now() + RETRY_FOR;
    while (Date.now() < until && !this.leaving) {
      try {
        if (this.server) {
          await this._ws('join', 6000);
          this.reconnecting = false;
          this.onReconnecting(false);
          this.onReconnected();
          return;
        }
        if (this.peer.destroyed) break;
        if (this.peer.disconnected) { try { this.peer.reconnect(); } catch {} await new Promise((r) => setTimeout(r, 1500)); }
        if (!this.peer.disconnected) {
          await this._connect(6000);
          this.reconnecting = false;
          this.onReconnecting(false);
          this.onReconnected();
          return;
        }
      } catch { /* l'hôte ne répond pas encore */ }
      await new Promise((r) => setTimeout(r, 2500));
    }
    this.reconnecting = false;
    this.onReconnecting(false);
    if (!this.leaving) this.onHostLost();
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
    if (this.server) { if (this.sock && this.sock.readyState === 1) this.sock.send(JSON.stringify(msg)); return; }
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
