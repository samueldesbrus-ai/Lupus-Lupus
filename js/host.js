// Moteur de partie, exécuté uniquement chez l'hôte (le joueur qui crée la salle).
import { dealRoles, ROLES } from './roles.js';
import { HOUSES, PLACE, BELL } from './layout.js';

const COLORS = ['#f4a7a3', '#a8d5ba', '#f6d186', '#a7c7e7', '#d4a5d8', '#f7b886',
  '#9fd8d3', '#e8b4c8', '#c5d88a', '#b9b3e6', '#f2c4a0', '#8fc1b5'];

const KILL_RANGE = 2.2, REPORT_RANGE = 2.8, HOUSE_RANGE = 2.4, BELL_RANGE = 2.6;
const KILL_COOLDOWN = 25000;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Host {
  constructor(net) {
    this.net = net;
    this.players = new Map();
    this.order = [];
    this.phase = 'lobby';
    this.settings = {
      roles: { voyante: true, capitaine: true, 'petite-fille': true, chasseur: true },
      durations: { jour: 60, nuit: 90, debat: 90, vote: 30 },
    };
    this.bodies = [];
    this.pending = []; // morts de la nuit à révéler en réunion
    this.votes = new Map();
    this.day = 0;
    net.onHost = (from, msg) => this.handle(from, msg);
    net.onLeave = (id) => this.leave(id);
    this.tick = setInterval(() => this.update(), 100);
  }

  // ---------- Messages des joueurs ----------
  handle(from, m) {
    const p = this.players.get(from);
    switch (m.t) {
      case 'hello': return this.join(from, m.name);
      case 'settings': if (from === this.net.id && this.phase === 'lobby') { this.settings = m.settings; this.sendLobby(); } return;
      case 'start': if (from === this.net.id && this.phase === 'lobby') this.start(); return;
      case 'restart': if (from === this.net.id && this.phase === 'fin') this.toLobby(); return;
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
      case 'vote': return this.vote(p, m.target);
      case 'shoot': return this.shoot(p, this.players.get(m.target));
    }
  }

  frozen() { return this.phase.startsWith('reunion') || this.phase === 'pioche' || this.phase === 'chasseur'; }

  // ---------- Salon ----------
  join(id, name) {
    if (this.players.has(id)) return;
    if (this.phase !== 'lobby') { this.net.toOne(id, { t: 'refused', why: 'La partie a déjà commencé.' }); return; }
    if (this.players.size >= 12) { this.net.toOne(id, { t: 'refused', why: 'La salle est pleine (12 joueurs).' }); return; }
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
    this.players.set(id, { id, name: (name || 'Anonyme').slice(0, 16), color, x: 0, z: 0, f: 1, m: 0, lantern: true });
    this.order.push(id);
    this.net.toOne(id, { t: 'welcome', id, host: this.net.id });
    this.sendLobby();
  }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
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

  sendLobby() {
    this.net.toAll({
      t: 'lobby', code: this.net.code, host: this.net.id, settings: this.settings,
      players: this.order.map((id) => { const p = this.players.get(id); return { id, name: p.name, color: p.color }; }),
    });
  }

  toLobby() {
    this.phase = 'lobby';
    for (const p of this.players.values()) { delete p.role; p.alive = true; }
    this.sendLobby();
  }

  // ---------- Début de partie ----------
  start() {
    const ids = [...this.order];
    const deck = dealRoles(ids.length, this.settings.roles);
    const spots = HOUSES.map((_, i) => i);
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    ids.forEach((id, i) => {
      const p = this.players.get(id);
      Object.assign(p, { role: deck[i], alive: true, inHouse: false, house: spots[i], lastKill: 0, lantern: true, bellUsed: false, seenTonight: false, m: 0 });
      const h = HOUSES[p.house];
      p.x = h.door.x; p.z = h.door.z;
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
    if (phase === 'nuit') for (const p of this.players.values()) { p.seenTonight = false; p.lantern = true; }
    this.sendState();
  }

  sendState() {
    this.net.toAll({
      t: 'state', phase: this.phase, remaining: this.endsAt ? this.endsAt - Date.now() : 0, day: this.day,
      extra: this.extra,
      bodies: this.bodies,
      players: this.order.filter((id) => this.players.has(id)).map((id) => {
        const p = this.players.get(id);
        return { id, name: p.name, color: p.color, alive: p.alive, house: p.house, inHouse: p.inHouse };
      }),
    });
  }

  update() {
    // positions
    if (this.phase !== 'lobby') {
      const list = [];
      for (const p of this.players.values()) list.push([p.id, +p.x.toFixed(2), +p.z.toFixed(2), p.f, p.m ? 1 : 0, p.lantern ? 1 : 0, p.inHouse ? 1 : 0, p.alive ? 1 : 0]);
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
      case 'chasseur': return this.shoot(this.players.get(this.extra.hunter), null);
      case 'reunion-verdict': return this.nextDay();
    }
  }

  // ---------- Actions ----------
  house(p) {
    if (!p.alive || this.frozen() || this.phase === 'fin') return;
    const h = HOUSES[p.house];
    if (p.inHouse) {
      p.inHouse = false; p.x = h.door.x; p.z = h.door.z;
      this.net.toOne(p.id, { t: 'tp', x: p.x, z: p.z });
    } else if (dist(p, h.door) < HOUSE_RANGE) {
      p.inHouse = true;
    } else return;
    this.sendState();
  }

  kill(p, v) {
    if (this.phase !== 'nuit' || !v || !p.alive || !v.alive || p.inHouse || v.inHouse) return;
    if (p.role !== 'loup-garou' || v.role === 'loup-garou') return;
    if (Date.now() - p.lastKill < KILL_COOLDOWN || dist(p, v) > KILL_RANGE) return;
    p.lastKill = Date.now();
    this.die(v, 'loup');
    this.bodies.push({ id: v.id, x: v.x, z: v.z, f: v.f });
    this.pending.push(v.id);
    this.net.toOne(p.id, { t: 'killed', cooldown: KILL_COOLDOWN });
    this.net.toOne(v.id, { t: 'devoured' });
    this.sendState();
    this.checkWin();
  }

  report(p) {
    if (!p.alive || p.inHouse || !(this.phase === 'nuit' || this.phase === 'jour')) return;
    const b = this.bodies.find((b) => dist(p, b) < REPORT_RANGE);
    if (b) this.reunion('corps', { by: p.id, body: b.id });
  }

  bell(p) {
    if (!p.alive || p.inHouse || p.bellUsed || this.phase !== 'jour' || dist(p, BELL) > BELL_RANGE) return;
    p.bellUsed = true;
    this.reunion('cloche', { by: p.id });
  }

  see(p, v) {
    if (this.phase !== 'nuit' || !v || !p.alive || p.role !== 'voyante' || p.seenTonight || v.id === p.id) return;
    p.seenTonight = true;
    this.net.toOne(p.id, { t: 'seen', id: v.id, name: v.name, role: v.role });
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
      const a = (i / alive.length) * Math.PI * 2 + Math.PI / 2;
      p.x = PLACE.x + Math.cos(a) * 4.2; p.z = PLACE.z + Math.sin(a) * 4.2; p.inHouse = false; p.m = 0;
      p.f = Math.cos(a) > 0 ? -1 : 1;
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
    this.setPhase('reunion-debat', this.settings.durations.debat, this.reunionInfo);
  }

  vote(p, target) {
    if (this.phase !== 'reunion-vote' || !p.alive) return;
    if (target !== 'skip' && !(this.players.get(target)?.alive)) return;
    this.votes.set(p.id, target);
    this.net.toAll({ t: 'votes', votes: [...this.votes.entries()] });
    const alive = [...this.players.values()].filter((x) => x.alive).length;
    if (this.votes.size >= alive) this.endsAt = Math.min(this.endsAt, Date.now() + 1500);
  }

  resolveVote() {
    const tally = new Map();
    for (const [voter, target] of this.votes) {
      const w = this.players.get(voter)?.role === 'capitaine' ? 2 : 1;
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
