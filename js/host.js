// Moteur de partie, exécuté uniquement chez l'hôte (le joueur qui crée la salle).
import { dealRoles, ROLES } from './roles.js?v=20261204142616';
import { HOUSES, PLACE, BELL, RANGE, SPEED, step, dirFrom, meetingSpot, randomSpot, describe, STATIONS, STATION_RANGE } from './world2d.js?v=20261204142616';

const COLORS = ['#f4a7a3', '#a8d5ba', '#f6d186', '#a7c7e7', '#d4a5d8', '#f7b886',
  '#9fd8d3', '#e8b4c8', '#c5d88a', '#b9b3e6', '#f2c4a0', '#8fc1b5'];

const KILL_RANGE = RANGE.kill, REPORT_RANGE = RANGE.report, HOUSE_RANGE = RANGE.house, BELL_RANGE = RANGE.bell;
const BELL_DELAY = 30000;   // la cloche se débloque après 30 s de journée
const KILL_COOLDOWN = 25000;
const WOLF_TIME = 4200; // durée de la forme de loup après une attaque
const SHOVE_RANGE = 150, SHOVE_CD = 6000;   // portée large côté serveur : les positions y arrivent avec un léger retard
const SEE_RANGE = 150, SPY_RANGE = 170, POTION_RANGE = 95;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// Prénoms des douze villageois dessinés, dans l'ordre des planches (le n-ième joueur porte le n-ième costume).
const BOT_NAMES = ['Basile', 'Alma', 'Idris', 'Jeanne', 'Milo', 'Naya', 'Éloi', 'Rosa', 'Sacha', 'Inès', 'Abel', 'Maëlle'];

export class Host {
  constructor(net, opts = {}) {
    this.net = net;
    this.solo = !!opts.solo;
    this.botSeq = 0;
    this.players = new Map();
    this.order = [];
    this.phase = 'lobby';
    this.settings = {
      roles: { voyante: true, capitaine: true, 'petite-fille': true, chasseur: true, sorciere: true },
      durations: { jour: 60, nuit: 90, debat: 90, vote: 30 },
    };
    this.bodies = [];
    this.pending = []; // morts de la nuit à révéler en réunion
    this.votes = new Map();
    this.day = 0;
    net.onHost = (from, msg) => this.handle(from, msg);
    net.onLeave = (id) => this.drop(id);
    this.tick = setInterval(() => this.update(), 100);
  }

  // L'administrateur de la salle (lancer, réglages) : l'hôte sur téléphone, ou le créateur quand la partie tourne sur un serveur.
  adminId() { return this.admin ?? this.net.id; }
  isAdmin(id) { return id === this.adminId(); }

  // ---------- Messages des joueurs ----------
  handle(from, m) {
    const p = this.players.get(from);
    switch (m.t) {
      case 'rtc': {   // vocal : on relaie la signalisation WebRTC (le son, lui, passe en direct entre joueurs)
        if (!p || !m.d) return;
        const out = { t: 'rtc', from, d: m.d };
        if (m.to === '*') { for (const q of this.players.values()) if (q.id !== from && !q.bot) this.net.toOne(q.id, out); }
        else if (this.players.has(m.to)) this.net.toOne(m.to, out);
        return;
      }
      case 'hello': return this.join(from, m.name);
      case 'settings': if (this.isAdmin(from) && this.phase === 'lobby') { this.settings = m.settings; this.sendLobby(); } return;
      case 'start': if (this.isAdmin(from) && this.phase === 'lobby') this.start(); return;
      case 'restart': if (this.isAdmin(from) && this.phase === 'fin') this.toLobby(); return;
      case 'addbot': if (this.isAdmin(from) && this.phase === 'lobby') this.addBot(); return;
      case 'rmbot': if (this.isAdmin(from) && this.phase === 'lobby') this.removeBot(); return;
      case 'skin': {   // choix du villageois dans le salon
        const p = this.players.get(from), k = m.skin | 0;
        if (!p || this.phase !== 'lobby' || k < 0 || k > 11) return;
        if ([...this.players.values()].some((q) => q !== p && q.skin === k)) return;
        p.skin = k; this.sendLobby(); return;
      }
      case 'rename': {
        const p = this.players.get(from);
        if (p && this.phase === 'lobby' && m.name) { p.name = String(m.name).slice(0, 16); this.sendLobby(); }
        return;
      }
      case 'skip': if (this.isAdmin(from) && this.solo && this.endsAt) this.endsAt = Date.now(); return;
    }
    if (!p) return;
    switch (m.t) {
      case 'mv':
        if (p.inHouse || this.frozen()) return;
        p.x = m.x; p.z = m.z; p.f = m.f; p.m = m.m;
        return;
      case 'lantern': p.lantern = !!m.on; return;
      case 'house': return this.house(p);
      case 'kill': return this.kill(p, this.players.get(m.target));
      case 'report': return this.report(p);
      case 'bell': return this.bell(p);
      case 'see': return this.see(p, this.players.get(m.target));
      case 'spy': return this.spy(p, m.house | 0);
      case 'potion': return this.potion(p, m.kind, m.target);
      case 'elect': return this.elect(p, m.target);
      case 'task': return this.task(p, m.station, !!m.sabotage);
      case 'vote': return this.vote(p, m.target);
      case 'shoot': return this.shoot(p, this.players.get(m.target));
      case 'shove': return this.shove(p, this.players.get(m.target));
      case 'chat': return this.chat(p, m.text);
    }
  }

  frozen() { return this.phase.startsWith('reunion') || this.phase === 'pioche' || this.phase === 'chasseur'; }

  // ---------- Salon ----------
  join(id, name) {
    if (this.players.has(id)) return this.rejoin(id);
    if (this.phase !== 'lobby') { this.net.toOne(id, { t: 'refused', why: 'La partie a déjà commencé.' }); return; }
    if (this.players.size >= 12) { this.net.toOne(id, { t: 'refused', why: 'La salle est pleine (12 joueurs).' }); return; }
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
    this.players.set(id, { id, name: (name || 'Anonyme').slice(0, 16), color, x: 0, z: 0, f: 0, m: 0, lantern: true, skin: this.freeSkin() });
    this.order.push(id);
    if (this.net.server && !this.admin) this.admin = id;
    this.net.toOne(id, { t: 'welcome', id, host: this.adminId() });
    this.sendLobby();
  }

  // Connexion perdue : on garde la place du joueur un moment (il a peut-être juste ouvert WhatsApp).
  drop(id) {
    const p = this.players.get(id);
    if (!p || p.bot) return;
    p.offline = true;
    clearTimeout(p.dropTimer);
    p.dropTimer = setTimeout(() => { if (p.offline) this.leave(id); }, this.phase === 'lobby' ? 60000 : 120000);
    if (this.phase === 'lobby') this.sendLobby();
  }

  // Le même appareil revient : il retrouve sa place, son villageois, son rôle et l'état de la partie.
  rejoin(id) {
    const p = this.players.get(id);
    clearTimeout(p.dropTimer);
    p.offline = false;
    this.net.toOne(id, { t: 'welcome', id, host: this.adminId() });
    if (this.phase === 'lobby') { this.sendLobby(); return; }
    if (p.role) {
      const wolves = this.order.filter((q) => this.players.get(q)?.role === 'loup-garou');
      this.net.toOne(id, { t: 'you', role: p.role, allies: p.role === 'loup-garou' ? wolves : [] });
    }
    this.net.toOne(id, this.stateMsg());
    this.net.toOne(id, { t: 'tp', x: p.x, z: p.z });
    if (this.phase === 'reunion-election' && this.evotes) this.net.toOne(id, { t: 'votes', votes: [...this.evotes.entries()] });
    else if (this.phase.startsWith('reunion')) this.net.toOne(id, { t: 'votes', votes: [...this.votes.entries()] });
  }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.net.server && this.admin === id) {   // le créateur est parti : la main passe au joueur suivant
      this.admin = this.order.find((q) => q !== id && !this.players.get(q)?.bot && !this.players.get(q)?.offline) ?? null;
    }
    if (this.phase === 'lobby' || this.phase === 'fin') {
      this.players.delete(id);
      this.order = this.order.filter((x) => x !== id);
      this.sendLobby();
      return;
    }
    if (p.alive) {
      this.die(p, 'parti');
      this.net.toAll({ t: 'death', id: p.id, role: p.role, cause: 'parti', name: p.name });
      this.checkWin();
    }
  }

  // Premier villageois libre (12 personnages, un par joueur)
  freeSkin(pref) {
    const taken = new Set([...this.players.values()].map((p) => p.skin));
    if (pref !== undefined && !taken.has(pref)) return pref;
    for (let i = 0; i < 12; i++) if (!taken.has(i)) return i;
    return 0;
  }

  sendLobby() { this.net.toAll(this.lobbyMsg()); }

  lobbyMsg() {
    return ({
      t: 'lobby', code: this.net.code, host: this.adminId(), settings: this.settings, solo: this.solo,
      players: this.order.map((id) => { const p = this.players.get(id); return { id, name: p.name, color: p.color, bot: !!p.bot, skin: p.skin, off: !!p.offline }; }),
    });
  }

  // ---------- Bots (mode test) ----------
  addBot() {
    if (this.players.size >= 12) return;
    const used = new Set([...this.players.values()].map((p) => p.name));
    const skin = this.freeSkin();
    let name = BOT_NAMES[skin];
    if (used.has(name)) name = BOT_NAMES.find((n) => !used.has(n)) || `Bot ${this.botSeq + 1}`;
    const id = `bot-${++this.botSeq}`;
    this.players.set(id, { id, name, color: '#ccc', x: 0, z: 0, f: 0, m: 0, lantern: true, bot: true, skin });
    this.order.push(id);
    const used2 = new Set([...this.players.values()].filter((p) => p.id !== id).map((p) => p.color));
    this.players.get(id).color = COLORS.find((c) => !used2.has(c)) || COLORS[0];
    this.sendLobby();
  }

  removeBot() {
    const id = [...this.order].reverse().find((x) => this.players.get(x)?.bot);
    if (!id) return;
    this.players.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this.sendLobby();
  }

  randomGoal() {
    const r = Math.random();
    if (r < 0.3) { const h = pick(HOUSES); return { x: h.door.x, z: h.door.z }; }
    return randomSpot();
  }

  botsTick() {
    if (this.phase !== 'jour' && this.phase !== 'nuit') return;
    const night = this.phase === 'nuit';
    const elapsed = Date.now() - this.phaseStart;
    const stepLen = SPEED * 0.1;
    for (const p of this.players.values()) {
      if (!p.bot || !p.alive) continue;
      const home = HOUSES[p.house].door;
      p.m = 0;
      if (p.inHouse) {
        if (!night && Math.random() < 0.03) { p.inHouse = false; p.x = home.x; p.z = home.z + 12; this.sendState(); }
        continue;
      }
      if (p.push && p.push.t > 0) { [p.x, p.z] = step(p.x, p.z, p.push.dx * 28, p.push.dz * 28); p.push.t -= 100; p.m = 1; continue; }
      if (night && !p.lantern && Math.random() < 0.02) p.lantern = true;   // rallume sa lanterne
      if (p.wait > 0) { p.wait -= 100; continue; }
      let goal = p.goal;
      if (night && p.homebody && elapsed > 3000) {
        goal = home;
        if (dist(p, home) < 30) { p.inHouse = true; this.sendState(); continue; }
      }
      if (night && p.role === 'loup-garou' && elapsed > 10000) {
        let prey = null, bd = 460;
        for (const q of this.players.values()) {
          if (!q.alive || q.inHouse || q.role === 'loup-garou') continue;
          const d = dist(p, q);
          if (d < bd) { bd = d; prey = q; }
        }
        if (prey) {
          goal = { x: prey.x, z: prey.z };
          if (bd < KILL_RANGE * 0.85) this.kill(p, prey);
        }
      }
      if (p.role !== 'loup-garou' && this.bodies.some((b) => dist(p, b) < REPORT_RANGE) && Math.random() < 0.08) { this.report(p); return; }
      const Q = this.quest;
      if (!night && Q && !Q.ok) {
        const done = Q.did.get(p.id) || new Set();
        const now = Date.now();
        if (!p.station || done.has(p.station) || (Q.broken[p.station] || 0) > now) {
          const free = STATIONS.filter((s) => !done.has(s.id) && (Q.broken[s.id] || 0) < now);
          p.station = free.length && Math.random() < 0.7 ? pick(free).id : null;
        }
        const st = STATIONS.find((s) => s.id === p.station);
        if (st) {
          goal = p.goal = st;
          if (dist(p, st) < STATION_RANGE * 0.6) {
            p.wait = 3500 + Math.random() * 2500;
            const sab = p.role === 'loup-garou' && Math.random() < 0.4;
            setTimeout(() => this.task(p, st.id, sab), p.wait - 200);
            p.station = null;
            continue;
          }
        }
      }
      if (!goal || dist(p, goal) < 14 || (p.stuck || 0) > 12) {
        p.goal = goal = this.randomGoal();
        p.stuck = 0;
        if (Math.random() < 0.35) { p.wait = 800 + Math.random() * 2500; continue; }
      }
      const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz) || 1;
      const sl = Math.min(stepLen, d);
      const [nx, nz] = step(p.x, p.z, (dx / d) * sl, (dz / d) * sl);
      p.stuck = Math.hypot(nx - p.x, nz - p.z) < sl * 0.3 ? (p.stuck || 0) + 1 : 0;
      if (Math.hypot(nx - p.x, nz - p.z) > 0.5) p.f = dirFrom(dx, dz);
      p.x = nx; p.z = nz; p.m = 1;
    }
  }

  botsVote() {
    for (const p of this.players.values()) {
      if (!p.bot || !p.alive) continue;
      setTimeout(() => {
        if (this.phase !== 'reunion-vote' || !p.alive || this.votes.has(p.id)) return;
        const others = [...this.players.values()].filter((q) => q.alive && q.id !== p.id && !(p.role === 'loup-garou' && q.role === 'loup-garou'));
        const counts = new Map();
        for (const t of this.votes.values()) if (t !== 'skip') counts.set(t, (counts.get(t) || 0) + 1);
        const lead = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
        let target;
        if (lead && Math.random() < 0.45 && !(p.role === 'loup-garou' && this.players.get(lead[0])?.role === 'loup-garou')) target = lead[0];
        else if (Math.random() < 0.12 || !others.length) target = 'skip';
        else target = pick(others).id;
        this.vote(p, target);
      }, 1500 + Math.random() * 5000);
    }
  }

  toLobby() {
    this.phase = 'lobby';
    for (const p of this.players.values()) { delete p.role; p.alive = true; }
    this.sendLobby();
  }

  // ---------- Début de partie ----------
  start() {
    this.bellDay = -1;
    this.captain = null;
    const ids = [...this.order];
    const deck = dealRoles(ids.length, this.settings.roles);
    const want = this.solo && this.settings.testRole;
    if (want && want !== 'random') {
      const i = ids.indexOf(this.net.id), j = deck.indexOf(want);
      if (j >= 0) [deck[i], deck[j]] = [deck[j], deck[i]];
      else {
        if (deck[i] === 'loup-garou') { const k = deck.indexOf('villageois', 0); if (k >= 0 && k !== i) deck[k] = 'loup-garou'; }
        deck[i] = want;
      }
    }
    // quatre chaumières pour tout le village : on se les partage
    const spots = ids.map((_, i) => i % HOUSES.length);
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    ids.forEach((id, i) => {
      const p = this.players.get(id);
      Object.assign(p, { role: deck[i], alive: true, inHouse: false, house: spots[i], lastKill: 0, lantern: true, bellUsed: false, seenTonight: false, m: 0, usedLife: false, usedDeath: false, cause: null });
      const h = HOUSES[p.house];
      p.x = h.door.x + ((i % 3) - 1) * 40; p.z = h.door.z + 10;
      if (p.skin === undefined) p.skin = this.freeSkin();
    });
    this.day = 1;
    this.bodies = []; this.pending = []; this.votes.clear();
    const wolves = ids.filter((id) => this.players.get(id).role === 'loup-garou');
    for (const id of ids) {
      const p = this.players.get(id);
      this.net.toOne(id, { t: 'you', role: p.role, allies: p.role === 'loup-garou' ? wolves : [] });
    }
    this.setPhase('pioche', 7);
  }

  // ---------- Phases ----------
  setPhase(phase, seconds, extra = {}) {
    this.phase = phase;
    this.endsAt = seconds ? Date.now() + seconds * 1000 : 0;
    this.extra = extra;
    this.phaseStart = Date.now();
    if (phase === 'nuit') {   // chasse limitée : 1 victime par nuit pour toute la meute (2 si 3 loups ou plus)
      this.huntLeft = this.huntQuota();
      this.tellPack();
    }
    if (phase !== 'nuit') for (const p of this.players.values()) p.wolfUntil = 0;
    if (this.quest && phase !== 'jour') {   // la journée s'achève : commande ratée ?
      if (!this.quest.ok) this.net.toAll({ t: 'toast', text: 'Le colporteur repart les mains vides… Il ne dira rien de ce qu\'il a vu.' });
      this.quest = null;
    }
    if (phase === 'jour' && this.settings.quests !== false && this.day >= 2 && (this.day - 2) % 3 === 0) {
      const alive = [...this.players.values()].filter((p) => p.alive).length;
      this.quest = { need: Math.max(4, Math.round(alive * 1.25)), done: 0, ok: false, broken: {}, did: new Map() };
    }
    if (phase === 'nuit') for (const p of this.players.values()) { p.seenTonight = false; p.lantern = true; p.homebody = p.bot && p.role !== 'loup-garou' && Math.random() < 0.35; }
    if (phase === 'reunion-vote') this.botsVote();
    if (phase === 'reunion-election') for (const b of this.players.values()) {
      if (!b.bot || !b.alive) continue;
      setTimeout(() => { if (this.phase === 'reunion-election') this.elect(b, pick([...this.players.values()].filter((q) => q.alive)).id); }, 1200 + Math.random() * 6000);
    }
    if (phase === 'chasseur' && this.players.get(extra.hunter)?.bot) {
      setTimeout(() => {
        const h = this.players.get(extra.hunter);
        const t = pick([...this.players.values()].filter((q) => q.alive && q.id !== h.id));
        this.shoot(h, t || null);
      }, 2500);
    }
    this.sendState();
  }

  sendState() { this.net.toAll(this.stateMsg()); }

  stateMsg() {
    return ({
      t: 'state', phase: this.phase, remaining: this.endsAt ? this.endsAt - Date.now() : 0, day: this.day,
      extra: this.extra, captain: this.captain || null,
      bell: { openIn: this.phase === 'jour' ? Math.max(0, this.phaseStart + BELL_DELAY - Date.now()) : -1, rung: this.bellDay === this.day, used: this.order.filter((id) => this.players.get(id)?.bellUsed) },
      quest: this.quest ? { need: this.quest.need, done: this.quest.done, ok: this.quest.ok, broken: this.quest.broken } : null,
      bodies: this.bodies,
      players: this.order.filter((id) => this.players.has(id)).map((id) => {
        const p = this.players.get(id);
        return { id, name: p.name, color: p.color, alive: p.alive, house: p.house, inHouse: p.inHouse, skin: p.skin };
      }),
    });
  }

  update() {
    if (this.solo) this.botsTick();
    // positions
    if (this.phase !== 'lobby') {
      const list = [];
      const now = Date.now();
      for (const p of this.players.values()) list.push([p.id, Math.round(p.x), Math.round(p.z), p.f, p.m ? 1 : 0, p.lantern ? 1 : 0, p.inHouse ? 1 : 0, p.alive ? 1 : 0, (p.wolfUntil || 0) > now ? 1 : 0]);
      this.net.toAll({ t: 'poses', p: list });
    }
    if (!this.endsAt || Date.now() < this.endsAt) return;
    const d = this.settings.durations;
    switch (this.phase) {
      case 'pioche': return this.setPhase('jour', d.jour);
      case 'jour': return this.setPhase('nuit', d.nuit);
      case 'nuit': return this.reunion('matin');
      case 'reunion-revel': return this.afterReveal();
      case 'reunion-debat': return this.setPhase('reunion-vote', d.vote, this.extra);
      case 'reunion-vote': return this.resolveVote();
      case 'reunion-election': return this.resolveElection();
      case 'chasseur': return this.shoot(this.players.get(this.extra.hunter), null);
      case 'reunion-verdict': return this.nextDay();
    }
  }

  // ---------- Actions ----------
  house(p) {
    if (!p.alive || this.frozen() || this.phase === 'fin') return;
    const h = HOUSES[p.house];
    if (p.inHouse) {
      p.inHouse = false; p.x = h.door.x; p.z = h.door.z + 12;
      this.net.toOne(p.id, { t: 'tp', x: p.x, z: p.z });
    } else if (dist(p, h.door) < HOUSE_RANGE) {
      p.inHouse = true;
    } else return;
    this.sendState();
  }

  // Discussion : au village, seuls les voisins entendent ; au conseil, tout le monde ; les morts entre eux.
  chat(p, text) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    if (!text) return;
    const now = Date.now();
    if (now - (p.lastChat || 0) < 600) return;
    p.lastChat = now;
    const open = this.phase === 'lobby' || this.phase === 'pioche' || this.phase === 'fin' || this.phase.startsWith('reunion') || this.phase === 'chasseur';
    const msg = { t: 'chat', from: p.id, name: p.name, text, dead: !p.alive, open };
    for (const q of this.players.values()) {
      if (q.bot) continue;
      if (!p.alive && q.alive && this.phase !== 'fin') continue;
      if (!open && p.alive && q.alive && q !== p) {
        if (p.inHouse !== q.inHouse || (p.inHouse && p.house !== q.house)) continue;
        if (!p.inHouse && dist(p, q) > 480) continue;
      }
      this.net.toOne(q.id, msg);
    }
  }

  // Les bots donnent leur avis au conseil (mode test)
  botsTalk() {
    const alive = [...this.players.values()].filter((p) => p.alive);
    const LINES = ['Je n\'ai rien vu de bizarre…', 'J\'étais au puits toute la journée.', 'Moi je trouve {x} un peu trop calme.', '{x}, tu étais où cette nuit ?',
      'Je vote {x}, c\'est louche.', 'On n\'a aucune preuve, attention.', 'J\'ai entendu un cri près de la rivière.', 'Ce n\'est pas moi, je le jure !', '{x} rôdait près des maisons hier soir.'];
    for (const b of alive.filter((p) => p.bot)) {
      if (Math.random() < 0.4) continue;
      setTimeout(() => {
        if (!this.phase.startsWith('reunion') || !b.alive) return;
        const other = pick(alive.filter((q) => q !== b));
        this.chat(b, pick(LINES).replace('{x}', other ? other.name : 'quelqu\'un'));
        b.lastChat = 0;
      }, 1500 + Math.random() * (this.settings.durations.debat * 800));
    }
  }

  // Épreuve du colporteur : chaque poste réussi fait avancer la commande ; un loup peut saboter
  task(p, sid, sabotage) {
    const Q = this.quest, st = STATIONS.find((s) => s.id === sid);
    if (!Q || Q.ok || this.phase !== 'jour' || !st || !p.alive || p.inHouse || dist(p, st) > STATION_RANGE + 30) return;
    const now = Date.now();
    if ((Q.broken[sid] || 0) > now) return;
    if (sabotage) {
      if (p.role !== 'loup-garou') return;
      Q.done = Math.max(0, Q.done - 2);
      Q.broken[sid] = now + 30000;
      setTimeout(() => { if (this.quest === Q) this.net.toAll({ t: 'sabotage', station: sid, label: st.label, x: st.x, z: st.z }); }, 1500);
    } else {
      const mine = Q.did.get(p.id) || new Set();
      if (mine.has(sid)) return;
      mine.add(sid); Q.did.set(p.id, mine);
      Q.done++;
      if (Q.done >= Q.need) { Q.ok = true; this.clue(); }
    }
    this.sendState();
  }

  // L'indice du colporteur : « parmi ces trois joueurs, il y a au moins un loup »
  clue() {
    const alive = [...this.players.values()].filter((p) => p.alive);
    const wolves = alive.filter((p) => p.role === 'loup-garou'), others = alive.filter((p) => p.role !== 'loup-garou');
    if (!wolves.length) return;
    let text;
    if (others.length >= 2) {
      const w = pick(wolves), a = pick(others), b = pick(others.filter((x) => x !== a));
      const trio = [w, a, b].sort(() => Math.random() - 0.5).map((x) => x.name);
      text = `Cette nuit, j'ai vu un loup rôder… Parmi ${trio[0]}, ${trio[1]} et ${trio[2]}, il y en a au moins un.`;
    } else {
      text = `Je l'ai vu de mes yeux : ${pick(others).name} n'est pas un loup.`;
    }
    this.net.toAll({ t: 'clue', text });
  }

  // Bousculer : repousse l'autre ; la nuit, sa lanterne s'éteint.
  shove(p, v) {
    if (!v || v === p || !p.alive || !v.alive || p.inHouse || v.inHouse || !(this.phase === 'jour' || this.phase === 'nuit')) {
      if (v && !p.bot) this.net.toOne(p.id, { t: 'shoveRes', ok: false, why: v.inHouse ? `${v.name} est rentré(e)` : `Impossible de bousculer ${v.name}` });
      return;
    }
    const now = Date.now();
    if (now - (p.lastShove || 0) < SHOVE_CD) return;
    const d = dist(p, v);
    if (d > SHOVE_RANGE) { if (!p.bot) this.net.toOne(p.id, { t: 'shoveRes', ok: false, why: `${v.name} s'est écarté(e) à temps` }); return; }
    p.lastShove = now;
    const dx = (v.x - p.x) / (d || 1), dz = (v.z - p.z) / (d || 1);
    const out = this.phase === 'nuit' && v.lantern;
    if (out) v.lantern = false;
    if (v.bot) { v.push = { dx, dz, t: 400 }; v.wait = 900; }
    this.net.toOne(v.id, { t: 'shoved', dx, dz, by: p.name, out });
    if (!p.bot) this.net.toOne(p.id, { t: 'shoveRes', ok: true, name: v.name, out, x: Math.round(v.x), z: Math.round(v.z) });
    this.net.toAll({ t: 'fx', k: 'bouscule', x: Math.round(v.x), z: Math.round(v.z) });
  }

  huntQuota() {
    const wolves = [...this.players.values()].filter((w) => w.alive && w.role === 'loup-garou').length;
    return wolves >= 3 ? 2 : 1;
  }

  tellPack() {
    for (const w of this.players.values()) if (w.role === 'loup-garou' && w.alive) this.net.toOne(w.id, { t: 'hunt', left: this.huntLeft, of: this.huntQuota() });
  }

  kill(p, v) {
    if (this.phase !== 'nuit' || !v || !p.alive || !v.alive || p.inHouse || v.inHouse) return;
    if (p.role !== 'loup-garou' || v.role === 'loup-garou') return;
    if (!(this.huntLeft > 0)) return this.net.toOne(p.id, { t: 'toast', text: 'La meute a assez chassé cette nuit. Retourne te fondre parmi les villageois…' });
    if (Date.now() - p.lastKill < KILL_COOLDOWN || dist(p, v) > KILL_RANGE) return;
    p.lastKill = Date.now();
    p.wolfUntil = Date.now() + WOLF_TIME;
    p.x = v.x; p.z = v.z;
    this.die(v, 'loup');
    this.bodies.push({ id: v.id, x: v.x, z: v.z, f: v.f, cause: 'loup' });
    this.pending.push(v.id);
    this.huntLeft--;
    this.tellPack();
    this.net.toOne(p.id, { t: 'killed', cooldown: KILL_COOLDOWN, x: v.x, z: v.z, wolf: WOLF_TIME });
    this.net.toOne(v.id, { t: 'devoured' });
    this.net.toAll({ t: 'cry', by: p.id, where: describe(v.x, v.z), x: Math.round(v.x), z: Math.round(v.z) });
    for (const w of this.players.values()) if (w.role === 'sorciere' && w.alive && !w.usedLife && !w.bot)
      this.net.toOne(w.id, { t: 'toast', text: `Les loups ont attaqué ${v.name}, ${describe(v.x, v.z)}. Rejoins son corps avant l'aube : ta potion de vie peut le ranimer.` });
    this.sendState();
    this.checkWin();
  }

  report(p) {
    if (!p.alive || p.inHouse || !(this.phase === 'nuit' || this.phase === 'jour')) return;
    const b = this.bodies.find((b) => dist(p, b) < REPORT_RANGE);
    if (b) this.reunion('corps', { by: p.id, body: b.id });
  }

  // Cloche : une fois par joueur et par partie, une seule fois par journée pour tout le village,
  // et pas dans les 30 premières secondes du jour (laisser le temps de vivre et d'enquêter).
  bell(p) {
    if (!p.alive || p.inHouse || this.phase !== 'jour' || dist(p, BELL) > BELL_RANGE) return;
    const no = (text) => this.net.toOne(p.id, { t: 'toast', text });
    if (p.bellUsed) return no('Tu as déjà sonné la cloche dans cette partie.');
    if (this.bellDay === this.day) return no("La cloche a déjà sonné aujourd'hui.");
    if (Date.now() - this.phaseStart < BELL_DELAY) return no('Trop tôt : la cloche se débloque après 30 secondes de journée.');
    p.bellUsed = true;
    this.bellDay = this.day;
    this.reunion('cloche', { by: p.id });
  }

  see(p, v) {
    if (this.phase !== 'nuit' || !v || !p.alive || p.role !== 'voyante' || p.seenTonight || v.id === p.id) return;
    if (p.inHouse || v.inHouse || !v.alive || dist(p, v) > SEE_RANGE) return;   // il faut s'approcher
    p.seenTonight = true;
    this.net.toOne(p.id, { t: 'seen', id: v.id, name: v.name, role: v.role });
  }

  // Petite fille : épie par la fenêtre d'une maison, la nuit, et voit qui est dedans
  spy(p, idx) {
    if (this.phase !== 'nuit' || !p.alive || p.inHouse || p.role !== 'petite-fille') return;
    const H = HOUSES[idx]; if (!H || dist(p, H.door) > SPY_RANGE) return;
    const now = Date.now(); if (now - (p.lastSpy || 0) < 4000) return; p.lastSpy = now;
    const inside = [...this.players.values()].filter((q) => q.alive && q.inHouse && q.house === idx);
    const owners = [...this.players.values()].filter((q) => q.house === idx).map((q) => q.name);
    this.net.toOne(p.id, { t: 'spied', house: idx, owners, inside: inside.map((q) => q.name) });
    for (const q of inside) this.net.toOne(q.id, { t: 'toast', text: 'Une ombre passe derrière le volet… quelqu\'un vous observe.' });
  }

  // Sorcière : une potion de vie (ranime un corps tout juste dévoré), une potion de mort (empoisonne un voisin)
  potion(p, kind, targetId) {
    if (this.phase !== 'nuit' || !p.alive || p.inHouse || p.role !== 'sorciere') return;
    if (kind === 'vie' && !p.usedLife) {
      const b = this.bodies.find((b) => dist(p, b) < REPORT_RANGE);
      const v = b && this.players.get(b.id);
      if (!v || v.cause !== 'loup') return;
      p.usedLife = true;
      v.alive = true; v.cause = null; v.inHouse = false; v.x = b.x; v.z = b.z;
      this.bodies = this.bodies.filter((x) => x !== b);
      this.pending = this.pending.filter((id) => id !== v.id);
      this.net.toOne(v.id, { t: 'revived', x: v.x, z: v.z });
      this.net.toOne(p.id, { t: 'toast', text: `Ta potion de vie ranime ${v.name}.` });
      this.net.toAll({ t: 'fx', k: 'vie', x: Math.round(v.x), z: Math.round(v.z) });
      this.sendState();
    }
    if (kind === 'mort' && !p.usedDeath) {
      const v = this.players.get(targetId);
      if (!v || v === p || !v.alive || v.inHouse || dist(p, v) > POTION_RANGE) return;
      p.usedDeath = true;
      this.die(v, 'poison');
      this.bodies.push({ id: v.id, x: v.x, z: v.z, f: v.f, cause: 'poison' });
      this.pending.push(v.id);
      this.net.toOne(v.id, { t: 'toast', text: 'Un goût amer… La sorcière t\'a empoisonné(e).' });
      this.net.toOne(p.id, { t: 'toast', text: `${v.name} s'effondre sans un bruit.` });
      this.sendState();
      this.checkWin();
    }
  }

  die(p, cause) {
    p.alive = false; p.inHouse = false; p.cause = cause;
  }

  // ---------- Réunion ----------
  reunion(reason, info = {}) {
    if (this.phase === 'fin') return;
    // tout le monde se rassemble autour du puits
    const alive = this.order.map((id) => this.players.get(id)).filter((p) => p && p.alive);
    alive.forEach((p, i) => {
      const sp = meetingSpot(i, alive.length);
      p.x = sp.x; p.z = sp.z; p.inHouse = false; p.m = 0;
      p.f = dirFrom(PLACE.x - p.x, PLACE.z - p.z);
      this.net.toOne(p.id, { t: 'tp', x: p.x, z: p.z });
    });
    const deaths = this.pending.map((id) => { const p = this.players.get(id); return { id, name: p.name, role: p.role, cause: p.cause }; });
    this.pending = [];
    this.bodies = [];
    this.votes.clear();
    const by = info.by ? this.players.get(info.by)?.name : null;
    this.reunionInfo = { reason, by, deaths };
    this.setPhase('reunion-revel', 3 + deaths.length * 3.5, this.reunionInfo);
    this.hunterQueue = deaths.filter((d) => d.role === 'chasseur').map((d) => d.id);
  }

  afterReveal() {
    if (this.checkWin()) return;
    if (this.hunterQueue && this.hunterQueue.length) {
      const h = this.hunterQueue.shift();
      this.afterHunter = 'debat';
      return this.setPhase('chasseur', 20, { hunter: h, hunterName: this.players.get(h).name });
    }
    if (this.settings.roles.capitaine && !this.players.get(this.captain)?.alive) {
      this.evotes = new Map();
      return this.setPhase('reunion-election', Math.max(20, this.settings.durations.vote), this.reunionInfo);
    }
    this.toDebate();
  }
  toDebate() {
    this.setPhase('reunion-debat', this.settings.durations.debat, this.reunionInfo);
    if (this.solo) this.botsTalk();
  }

  // Élection du capitaine : tout le monde vote, son vote comptera double ; on réélit s'il meurt
  elect(p, target) {
    if (this.phase !== 'reunion-election' || !p.alive || this.evotes.has(p.id)) return;
    if (!this.players.get(target)?.alive) return;
    this.evotes.set(p.id, target);
    this.net.toAll({ t: 'votes', votes: [...this.evotes.entries()] });
    if (this.evotes.size >= [...this.players.values()].filter((x) => x.alive).length) this.endsAt = Math.min(this.endsAt, Date.now() + 1500);
  }
  resolveElection() {
    const tally = new Map();
    for (const t of this.evotes.values()) tally.set(t, (tally.get(t) || 0) + 1);
    const alive = [...this.players.values()].filter((x) => x.alive);
    const max = Math.max(0, ...tally.values());
    const top = max ? [...tally.entries()].filter(([, n]) => n === max).map(([id]) => id) : alive.map((x) => x.id);
    this.captain = pick(top);
    const c = this.players.get(this.captain);
    this.net.toAll({ t: 'captain', id: c.id, name: c.name });
    this.votes.clear();
    this.net.toAll({ t: 'votes', votes: [] });
    this.toDebate();
  }

  vote(p, target) {
    if (this.phase !== 'reunion-vote' || !p.alive || this.votes.has(p.id)) return;
    if (target !== 'skip' && !(this.players.get(target)?.alive)) return;
    this.votes.set(p.id, target);
    this.net.toAll({ t: 'votes', votes: [...this.votes.entries()] });
    const alive = [...this.players.values()].filter((x) => x.alive).length;
    if (this.votes.size >= alive) this.endsAt = Math.min(this.endsAt, Date.now() + 1500);
  }

  resolveVote() {
    const tally = new Map();
    for (const [voter, target] of this.votes) {
      const w = voter === this.captain ? 2 : 1;
      tally.set(target, (tally.get(target) || 0) + w);
    }
    let best = null, max = 0, tie = false;
    for (const [t, n] of tally) {
      if (n > max) { best = t; max = n; tie = false; } else if (n === max) tie = true;
    }
    let verdict = { out: null };
    if (best && best !== 'skip' && !tie) {
      const p = this.players.get(best);
      this.die(p, 'vote');
      verdict = { out: p.id, name: p.name, role: p.role };
    }
    this.setPhase('reunion-verdict', verdict.out ? 6 : 3.5, verdict);
    if (verdict.out && this.players.get(verdict.out).role === 'chasseur') this.hunterAfterVerdict = verdict.out;
  }

  nextDay() {
    if (this.checkWin()) return;
    if (this.hunterAfterVerdict) {
      const h = this.hunterAfterVerdict; this.hunterAfterVerdict = null;
      this.afterHunter = 'jour';
      return this.setPhase('chasseur', 20, { hunter: h, hunterName: this.players.get(h).name });
    }
    this.day++;
    this.setPhase('jour', this.settings.durations.jour);
  }

  shoot(p, v) {
    if (this.phase !== 'chasseur' || !p || p.id !== this.extra.hunter) return;
    if (v && v.alive && v.id !== p.id) {
      this.die(v, 'chasseur');
      this.net.toAll({ t: 'death', id: v.id, name: v.name, role: v.role, cause: 'chasseur' });
      if (v.role === 'chasseur') this.hunterQueue = [...(this.hunterQueue || []), v.id];
    } else {
      this.net.toAll({ t: 'toast', text: `${p.name} n'a pas tiré.` });
    }
    // laisse le temps de voir la carte
    this.endsAt = 0;
    setTimeout(() => {
      if (this.phase !== 'chasseur') return;
      if (this.checkWin()) return;
      if (this.hunterQueue && this.hunterQueue.length) return this.afterReveal();
      if (this.afterHunter === 'debat') this.setPhase('reunion-debat', this.settings.durations.debat, this.reunionInfo);
      else { this.day++; this.setPhase('jour', this.settings.durations.jour); }
    }, v ? 4500 : 1500);
  }

  // ---------- Victoire ----------
  checkWin() {
    if (this.phase === 'fin') return true;
    const alive = [...this.players.values()].filter((p) => p.alive);
    const w = alive.filter((p) => p.role === 'loup-garou').length;
    const o = alive.length - w;
    let winner = null;
    if (w === 0) winner = 'village';
    else if (w >= o) winner = 'loups';
    if (!winner) return false;
    this.setPhase('fin', 0, {
      winner,
      roles: this.order.filter((id) => this.players.has(id)).map((id) => {
        const p = this.players.get(id); return { id, name: p.name, role: p.role, alive: p.alive, color: p.color };
      }),
    });
    return true;
  }
}

export { ROLES };
