// Serveur de parties Mala Luna — Cloudflare Worker + Durable Objects (offre gratuite).
//
// Une salle = un objet durable (nommé par son code à 4 lettres) qui fait tourner exactement la même logique
// de partie que le téléphone de l'hôte (js/host.js, copié dans src/jeu par tools/serveur-build.py).
// Les joueurs s'y connectent en WebSocket. Le vocal ne passe PAS par ici : il va en direct entre téléphones
// (WebRTC) ; le serveur ne relaie que la signalisation, et fournit des accès TURN Cloudflare (/turn).

import { Host } from './jeu/host.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const IDLE_MS = 10 * 60 * 1000;   // salle vide depuis 10 min : on arrête la partie (l'objet peut s'endormir)

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const m = url.pathname.match(/^\/salle\/([A-Z]{4})$/);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket attendu', { status: 426, headers: CORS });
      const stub = env.SALLES.get(env.SALLES.idFromName(m[1]));
      return stub.fetch(req);
    }
    if (url.pathname === '/turn') {
      // Accès au relais réservé aux joueurs connectés à une salle ouverte (personne d'autre ne peut l'utiliser)
      const code = url.searchParams.get('salle') || '', id = (url.searchParams.get('id') || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
      if (!/^[A-Z]{4}$/.test(code) || !id) return new Response('Refusé', { status: 403, headers: CORS });
      const ok = await env.SALLES.get(env.SALLES.idFromName(code)).fetch(`https://salle/joueur?id=${id}`);
      if (!ok.ok) return new Response('Refusé', { status: 403, headers: CORS });
      return turn(env);
    }
    if (url.pathname === '/') return new Response('Mala Luna : serveur de parties en ligne.', { headers: CORS });
    return new Response('Introuvable', { status: 404, headers: CORS });
  },
};

// Accès TURN de Cloudflare Realtime (1 000 Go gratuits par mois) pour le vocal quand le direct est impossible.
let turnPick = null;   // combinaison de clés qui a fonctionné (gardée en mémoire)
async function turn(env) {
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const stun = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  const id = (env.TURN_KEY_ID || '').trim(), tok = (env.TURN_KEY_API_TOKEN || '').trim();
  if (!id || !tok) return json({ iceServers: stun, erreur: 'clés absentes' });
  const ask = (kid, ktok) => fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(kid)}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ktok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 6 * 3600 }),
  });
  // Plusieurs façons d'avoir rangé les valeurs (chaîne « 32 caractères-32 caractères », clés inversées…) :
  // on essaie les combinaisons plausibles et on retient celle que Cloudflare accepte.
  const cands = [[id, tok], [id, tok.replace(/[-\s]/g, '')]];
  for (const v of [tok, id]) if (v.includes('-')) { const [a, b] = v.split('-'); cands.push([a, b], [b, a]); }
  cands.push([tok, id]);
  try {
    let r = null, last = null;
    const order = turnPick != null ? [cands[turnPick], ...cands] : cands;
    for (const [k, t] of order) {
      if (!k || !t) continue;
      r = await ask(k, t);
      if (r.ok) { turnPick = cands.findIndex((c) => c[0] === k && c[1] === t); break; }
      last = r; r = null;
    }
    if (!r) return json({ iceServers: stun, erreur: last?.status, detail: last ? (await last.text()).slice(0, 200) : '' });
    const j = await r.json();
    // les adresses en port 53 font souvent attendre les navigateurs : on les retire
    for (const s of j.iceServers || []) if (Array.isArray(s.urls)) s.urls = s.urls.filter((u) => !/:53(\?|$)/.test(u));
    return json(j);
  } catch (e) {
    return json({ iceServers: stun, erreur: String(e).slice(0, 200) });
  }
}

export class Salle {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.socks = new Map();   // id joueur -> WebSocket
    this.host = null;
    this.idleT = null;
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/joueur') {   // ce joueur est-il connecté à cette salle en ce moment ?
      const id = url.searchParams.get('id');
      return new Response(null, { status: this.host && this.socks.has(id) ? 204 : 403 });
    }
    const code = url.pathname.split('/').pop();
    const mode = url.searchParams.get('mode');
    const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
    const pair = new WebSocketPair();
    const [client, ws] = Object.values(pair);
    ws.accept();
    const fail = (why) => { ws.send(JSON.stringify({ t: '_err', why })); ws.close(4000, why); return new Response(null, { status: 101, webSocket: client }); };
    if (!id) return fail('id');

    if (mode === 'create') {
      if (this.host && this.socks.size) return fail('exists');   // code déjà utilisé par une partie en cours
      this.reset();
      this.host = this.newHost(code);
    } else if (!this.host) {
      return fail('introuvable');
    }

    // même appareil qui revient : on remplace l'ancienne connexion
    const old = this.socks.get(id);
    if (old && old !== ws) { old._replaced = true; try { old.close(4001, 'remplacé'); } catch {} }
    this.socks.set(id, ws);
    clearTimeout(this.idleT);
    ws.send('{"t":"_ok"}');

    ws.addEventListener('message', (e) => {
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.t === '_hb') { try { ws.send('{"t":"_hb"}'); } catch {} return; }
      if (this.socks.get(id) !== ws) return;
      this.net.onHost(id, msg);
    });
    const gone = () => {
      if (ws._replaced || this.socks.get(id) !== ws) return;
      this.socks.delete(id);
      this.net.onLeave(id);
      if (!this.socks.size) this.idleT = setTimeout(() => this.reset(), IDLE_MS);
    };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  newHost(code) {
    const socks = this.socks;
    this.net = {
      server: true, isHost: true, id: 'serveur', code,
      onHost: () => {}, onLeave: () => {},
      toAll(msg) { const s = JSON.stringify(msg); for (const w of socks.values()) { try { w.send(s); } catch {} } },
      toOne(to, msg) { const w = socks.get(to); if (w) { try { w.send(JSON.stringify(msg)); } catch {} } },
    };
    return new Host(this.net);
  }

  reset() {
    if (this.host) { clearInterval(this.host.tick); for (const p of this.host.players.values()) clearTimeout(p.dropTimer); }
    for (const w of this.socks.values()) { try { w.close(1000, 'fin'); } catch {} }
    this.socks.clear();
    this.host = null;
  }
}
