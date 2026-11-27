// Lupus Lupus — point d'entrée : écrans, réception des messages, rendu 3D, commandes.
import { Net } from './net.js';
import { Host } from './host.js';
import { ROLES, SPECIALS, cardUrl } from './roles.js';
import { Renderer2D } from './render2d.js';
import { Cards } from './cards.js';
import { sfx } from './audio.js';
import { HOUSES, PLACE, BELL, RANGE, SPEED, step, dirFrom } from './world2d.js';

const $ = (s) => document.querySelector(s);
const net = new Net();
let host = null;

const S = {
  me: null, hostId: null, role: null, allies: [], phase: 'home', players: [], byId: new Map(),
  endsAt: 0, day: 0, bodies: [], extra: {}, votes: new Map(), known: new Map(),
  killReadyAt: 0, seenTonight: false, lantern: true, inHouse: false,
  pos: { x: 0, z: 0 }, f: 0, moving: false, poses: new Map(), settings: null, lobbyPlayers: [],
};
window.__S = S; // debug
window.__dbg = { get night() { return nightF; }, get pull() { return pullT; } };
let nightF = 0, pullT = 0;

// ====================== Écrans ======================
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
}
let toastT = 0;
function toast(text, ms = 3200) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ====================== Accueil ======================
const params = new URLSearchParams(location.search);
const NORENDER = params.has('norender'); // tests automatiques
$('#name').value = localStorage.getItem('lupus-name') || '';
if (params.get('salle')) $('#code').value = params.get('salle').toUpperCase();

function myName() {
  const n = $('#name').value.trim();
  if (!n) { $('#homeMsg').textContent = "Écris d'abord ton prénom."; $('#name').focus(); return null; }
  localStorage.setItem('lupus-name', n);
  return n;
}

net.onClient = (m) => onMsg(m);
net.onHostLost = () => {
  if (host) return;
  alert("L'hôte a quitté la partie.");
  location.href = location.pathname + (net.local ? '?local=1' : '');
};

$('#btnCreate').onclick = async () => {
  const name = myName(); if (!name) return;
  $('#homeMsg').textContent = 'Création de la salle…';
  for (let i = 0; i < 4; i++) {
    try {
      await net.host(Net.makeCode());
      host = new Host(net);
      net.toHost({ t: 'hello', name });
      return;
    } catch (e) { console.warn(e); }
  }
  $('#homeMsg').textContent = 'Impossible de créer la salle. Vérifie ta connexion.';
};

// ---------- Mode test : seul avec des bots ----------
const soloBtn = document.createElement('button');
soloBtn.id = 'btnSolo';
soloBtn.className = 'btn ghost';
soloBtn.textContent = 'Tester seul avec des bots';
$('#btnCreate').after(soloBtn);
soloBtn.onclick = async () => {
  const name = $('#name').value.trim() || 'Moi';
  localStorage.setItem('lupus-name', name);
  await net.solo();
  host = new Host(net, { solo: true });
  host.settings.durations = { jour: 45, nuit: 60, debat: 20, vote: 15 };
  host.settings.testRole = 'random';
  net.toHost({ t: 'hello', name });
  setTimeout(() => { for (let i = 0; i < 6; i++) host.addBot(); }, 0);
};

const testBox = document.createElement('div');
testBox.id = 'testBox';
testBox.className = 'testbox';
$('#btnStart').before(testBox);

const nextBtn = document.createElement('button');
nextBtn.id = 'btnNext';
nextBtn.className = 'btn small';
nextBtn.textContent = 'Phase suivante ⏭';
nextBtn.onclick = () => net.toHost({ t: 'skip' });
$('#game').appendChild(nextBtn);



function renderTestBox(m) {
  testBox.style.display = m.solo ? '' : 'none';
  $('#btnCopy').style.display = m.solo ? 'none' : '';
  nextBtn.style.display = m.solo ? 'block' : 'none';

  if (!m.solo) return;
  const role = m.settings.testRole || 'random';
  const opts = [['random', 'Au hasard'], ...Object.entries(ROLES).filter(([, r]) => r.ready).map(([k, r]) => [k, r.name])];
  testBox.innerHTML = `<div><b>Partie d'essai</b> : les autres joueurs sont des bots. Le bouton « Phase suivante » en haut à droite fait avancer le jeu.</div>
    <label>Ta carte <select id="testRole">${opts.map(([k, n]) => `<option value="${k}" ${k === role ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div class="row"><button class="btn small ghost" id="botAdd">+ un bot</button><button class="btn small ghost" id="botRm">− un bot</button></div>
    <label class="check"><input type="checkbox" id="showRoles" ${S.showRoles ? 'checked' : ''}> Afficher les rôles des bots au-dessus de leur tête</label>`;
  $('#testRole').onchange = (e) => { const st = structuredClone(S.settings); st.testRole = e.target.value; net.toHost({ t: 'settings', settings: st }); };
  $('#botAdd').onclick = () => net.toHost({ t: 'addbot' });
  $('#botRm').onclick = () => net.toHost({ t: 'rmbot' });
  $('#showRoles').onchange = (e) => { S.showRoles = e.target.checked; };
}

$('#btnJoin').onclick = async () => {
  const name = myName(); if (!name) return;
  const code = $('#code').value.trim().toUpperCase();
  if (code.length !== 4) { $('#homeMsg').textContent = 'Le code fait 4 lettres.'; return; }
  $('#homeMsg').textContent = 'Connexion…';
  try {
    await net.join(code);
    net.toHost({ t: 'hello', name });
    setTimeout(() => { if (S.phase === 'home') $('#homeMsg').textContent = "Pas de réponse : vérifie le code."; }, 4000);
  } catch (e) {
    $('#homeMsg').textContent = 'Salle introuvable. Vérifie le code.';
  }
};
$('#code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnJoin').click(); });

// ====================== Salon ======================
const DUR_LABELS = { jour: 'Jour (s)', nuit: 'Nuit (s)', debat: 'Débat (s)', vote: 'Vote (s)' };

function renderLobby(m) {
  S.phase = 'lobby';
  S.hostId = m.host;
  S.settings = m.settings;
  S.lobbyPlayers = m.players;
  show('lobby');
  const isHost = !!host;
  $('#lobbyCode').textContent = m.code;
  renderTestBox(m);
  $('#lobbyCount').textContent = `(${m.players.length}/12)`;
  $('#lobbyPlayers').innerHTML = m.players.map((p) =>
    `<li><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${p.id === S.me ? ' (toi)' : ''}${p.id === m.host ? '<span class="host">hôte</span>' : ''}${p.bot ? '<span class="host">bot</span>' : ''}</li>`).join('');
  const n = m.players.length;
  $('#lobbyHint').textContent = n < 3 ? 'Il faut au moins 3 joueurs pour lancer.' : n < 6 ? 'Ça marche, mais c\'est plus drôle à partir de 6 joueurs.' : '';
  $('#btnStart').style.display = isHost ? '' : 'none';
  $('#btnStart').disabled = n < 3;
  $('#lobbyWait').style.display = isHost ? 'none' : '';
  // cartes
  const tog = $('#roleToggles');
  const wolves = n <= 7 ? 1 : n <= 10 ? 2 : 3;
  const items = [['loup-garou', true, `×${wolves}`, 'locked'], ['villageois', true, '', 'locked'],
    ...SPECIALS.map((k) => [k, !!m.settings.roles[k] && ROLES[k].ready, ROLES[k].ready ? '' : 'bientôt', ROLES[k].ready ? '' : 'soon'])];
  tog.innerHTML = items.map(([k, on, badge, cls]) =>
    `<div class="rt ${on ? '' : 'off'} ${cls}" data-k="${k}" title="${esc(ROLES[k].power)}"><img src="${cardUrl(k)}" alt="">${badge ? `<span class="badge">${badge}</span>` : ''}<div>${ROLES[k].name}</div></div>`).join('');
  tog.querySelectorAll('.rt').forEach((el) => {
    el.onclick = () => {
      const k = el.dataset.k;
      if (!isHost || el.classList.contains('locked') || el.classList.contains('soon')) { zoomCard(k); return; }
      const s = structuredClone(S.settings);
      s.roles[k] = !s.roles[k];
      net.toHost({ t: 'settings', settings: s });
      sfx.click();
    };
  });
  const d = $('#durations');
  d.innerHTML = Object.entries(m.settings.durations).map(([k, v]) =>
    `<label>${DUR_LABELS[k]}<input type="number" min="10" max="600" step="5" data-k="${k}" value="${v}" ${isHost ? '' : 'disabled'}></label>`).join('');
  d.querySelectorAll('input').forEach((inp) => {
    inp.onchange = () => {
      const s = structuredClone(S.settings);
      s.durations[inp.dataset.k] = Math.max(10, Math.min(600, +inp.value || 30));
      net.toHost({ t: 'settings', settings: s });
    };
  });
}
$('#btnStart').onclick = () => net.toHost({ t: 'start' });
$('#btnCopy').onclick = () => {
  const url = `${location.origin}${location.pathname}?salle=${net.code}${net.local ? '&local=1' : ''}`;
  navigator.clipboard?.writeText(url).then(() => toast('Lien copié !'), () => prompt('Lien à envoyer :', url));
};

function zoomCard(k, text) {
  const z = $('#cardzoom');
  z.querySelector('img').src = cardUrl(k);
  z.querySelector('p').textContent = text || ROLES[k].power;
  z.classList.add('show');
}
$('#cardzoom').onclick = () => $('#cardzoom').classList.remove('show');
$('#mycard').onclick = () => S.role && zoomCard(S.role);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ====================== Messages ======================
function onMsg(m) {
  switch (m.t) {
    case 'welcome': S.me = m.id; S.hostId = m.host; return;
    case 'refused': alert(m.why); location.reload(); return;
    case 'lobby': $('#end').classList.remove('show'); Cards.clear(); return renderLobby(m);
    case 'you':
      S.role = m.role; S.allies = m.allies.filter((id) => id !== S.me);
      return;
    case 'state': return onState(m);
    case 'poses':
      for (const [id, x, z, f, mv, lan, inH, alive] of m.p) S.poses.set(id, { x, z, f, m: mv, lan, inH, alive });
      return;
    case 'tp': S.pos.x = m.x; S.pos.z = m.z; return;
    case 'votes': S.votes = new Map(m.votes); sfx.vote(); return renderReunion();
    case 'seen':
      S.seenTonight = true;
      S.known.set(m.id, m.role);
      Cards.reveal(m.role, m.name, 'Vision de la voyante : toi seule vois cette carte.', 3200);
      return;
    case 'killed': S.killReadyAt = performance.now() + m.cooldown; sfx.bite(); return;
    case 'devoured': sfx.bite(); toast('Tu as été dévoré(e)… Tu erres désormais en fantôme.', 5000); return;
    case 'death':
      S.known.set(m.id, m.role);
      Cards.reveal(m.role, m.name, m.cause === 'chasseur' ? 'Touché(e) par la flèche du chasseur.' : 'A quitté le village.', 2800);
      return;
    case 'toast': toast(m.text); return;
  }
}

function onState(m) {
  const prev = S.phase;
  S.phase = m.phase;
  S.endsAt = performance.now() + m.remaining;
  S.day = m.day;
  S.extra = m.extra || {};
  S.bodies = m.bodies || [];
  S.players = m.players;
  S.byId = new Map(m.players.map((p) => [p.id, p]));
  const me = S.byId.get(S.me);
  if (me) {
    const wasIn = S.inHouse;
    S.inHouse = me.inHouse;
    if (wasIn !== S.inHouse) sfx.click();
  }
  if (prev !== m.phase) enterPhase(m.phase, prev);
  else if (m.phase.startsWith('reunion')) renderReunion();
}

const REASONS = { matin: 'Le village se réveille.', corps: 'Un corps a été découvert !', cloche: 'La cloche a sonné !' };
const CAUSES = { loup: 'Dévoré(e) par les loups cette nuit.', chasseur: 'Touché(e) par la flèche du chasseur.', parti: 'A quitté le village.', vote: 'Éliminé(e) par le village.' };

function enterPhase(ph, prev) {
  const me = S.byId.get(S.me);
  if (ph === 'pioche') {
    show('game');
    init2D();
    renderer.anim.clear();
    S.known = new Map();
    S.votes = new Map();
    S.killReadyAt = 0;
    const h = HOUSES[me.house];
    S.pos = { x: h.door.x, z: h.door.z + 10 };
    $('#mycard img').src = cardUrl(S.role);
    $('#mycard').style.display = 'block';
    const al = $('#allies');
    if (S.role === 'loup-garou' && S.allies.length) {
      al.style.display = 'block';
      al.textContent = 'Ta meute : ' + S.allies.map((id) => S.byId.get(id)?.name).join(', ');
    } else al.style.display = 'none';
    Cards.drawRole(S.role, ROLES[S.role].name, ROLES[S.role].power);
    toast(['Ta maison est celle en haut à gauche.', 'Ta maison est celle en haut à droite.', 'Ta maison est celle en bas à gauche.', 'Ta maison est celle en bas à droite.'][me.house], 6000);
  }
  if (ph !== 'pioche' && ph !== 'reunion-debat' && ph !== 'reunion-vote') Cards.flush();
  if (ph === 'jour') {
    pull();
    sfx.rooster();
    Cards.phase('jour', prev === 'pioche' ? 'Premier jour' : 'Le jour se lève', `Jour ${S.day}`);
  }
  if (ph === 'nuit') {
    pull();
    sfx.howl();
    S.seenTonight = false;
    S.lantern = true;
    Cards.phase('nuit', 'La nuit tombe', "Le village s'endort… les loups se réveillent.");
  }
  if (ph === 'reunion-revel') {
    sfx.bell();
    const x = S.extra;
    const sub = x.reason === 'corps' && x.by ? `${x.by} a trouvé un corps !` : x.reason === 'cloche' && x.by ? `${x.by} a sonné la cloche.` : REASONS[x.reason];
    Cards.phase('reunion', 'Réunion !', sub, 1300);
    for (const d of x.deaths || []) {
      S.known.set(d.id, d.role);
      Cards.reveal(d.role, d.name, CAUSES[d.cause] || '', 2400);
    }
    if (!x.deaths?.length && x.reason === 'matin') toast("Personne n'est mort cette nuit.");
  }
  if (ph === 'reunion-verdict') {
    const x = S.extra;
    if (x.out) { S.known.set(x.out, x.role); Cards.reveal(x.role, x.name, 'Éliminé(e) par le village.', 3600); }
    else toast('Égalité ou abstention : personne ne quitte le village.');
  }
  if (ph === 'chasseur') {
    if (S.extra.hunter === S.me) openPicker('Tire ta dernière flèche !', (id) => net.toHost({ t: 'shoot', target: id }), { cancel: false });
    else toast(`${S.extra.hunterName}, le chasseur, vise quelqu'un…`, 5000);
  }
  if (ph === 'fin') return showEnd();
  if (ph !== 'chasseur') closePicker();
  $('#reunion').classList.toggle('show', ph.startsWith('reunion') || ph === 'chasseur');
  renderReunion();
}

// ====================== Réunion ======================
function renderReunion() {
  if (!S.phase.startsWith('reunion') && S.phase !== 'chasseur') return;
  const me = S.byId.get(S.me);
  const canVote = S.phase === 'reunion-vote' && me?.alive;
  const stage = { 'reunion-revel': 'Révélations…', 'reunion-debat': 'Débat : discutez !', 'reunion-vote': 'Votez !', 'reunion-verdict': 'Verdict', chasseur: 'Le chasseur tire…' }[S.phase];
  $('#rStage').textContent = stage || '';
  $('#rTitle').textContent = 'Réunion';
  const tally = new Map();
  for (const [voter, target] of S.votes) {
    if (!tally.has(target)) tally.set(target, []);
    tally.get(target).push(voter);
  }
  const chip = (vid) => { const v = S.byId.get(vid); return `<span class="chip" title="${esc(v?.name)}" style="background:${v?.color}"></span>`; };
  $('#rGrid').innerHTML = S.players.map((p) => {
    const role = !p.alive ? S.known.get(p.id) : null;
    const img = role ? cardUrl(role) : cardUrl('dos');
    const cls = ['rp', p.alive ? '' : 'dead', canVote && p.alive ? 'votable' : '', S.votes.get(S.me) === p.id ? 'mine' : '', p.id === S.me ? 'me' : ''].join(' ');
    return `<div class="${cls}" data-id="${p.id}"><img src="${img}" alt=""><div class="nm" style="background:${p.color}">${esc(p.name)}</div><div class="chips">${(tally.get(p.id) || []).map(chip).join('')}</div></div>`;
  }).join('');
  $('#rGrid').querySelectorAll('.rp.votable').forEach((el) => { el.onclick = () => net.toHost({ t: 'vote', target: el.dataset.id }); });
  const skip = $('#btnSkip');
  skip.style.display = canVote ? '' : 'none';
  skip.textContent = `Ne voter contre personne${tally.get('skip') ? ` (${tally.get('skip').length})` : ''}`;
  skip.onclick = () => net.toHost({ t: 'vote', target: 'skip' });
}

// ====================== Sélecteur (voyante, chasseur) ======================
let pickCb = null;
function openPicker(title, cb, { cancel = true } = {}) {
  pickCb = cb;
  $('#pickTitle').textContent = title;
  const list = S.players.filter((p) => p.alive && p.id !== S.me);
  $('#pickList').innerHTML = list.map((p) => `<div class="rp" data-id="${p.id}"><img src="${cardUrl('dos')}" alt=""><div class="nm" style="background:${p.color}">${esc(p.name)}</div></div>`).join('');
  $('#pickList').querySelectorAll('.rp').forEach((el) => { el.onclick = () => { const f = pickCb; closePicker(); f && f(el.dataset.id); }; });
  $('#pickCancel').style.display = cancel ? '' : 'none';
  $('#picker').classList.add('show');
}
function closePicker() { pickCb = null; $('#picker').classList.remove('show'); }
$('#pickCancel').onclick = closePicker;

// ====================== Fin ======================
function showEnd() {
  $('#reunion').classList.remove('show');
  closePicker();
  const x = S.extra;
  const won = (x.winner === 'loups') === (S.role === 'loup-garou');
  $('#endTitle').textContent = (x.winner === 'loups' ? 'Les loups-garous l\'emportent !' : 'Le village l\'emporte !') + (won ? ' Bravo !' : '');
  setTimeout(() => {
    Cards.phase(x.winner === 'loups' ? 'loups' : 'village', x.winner === 'loups' ? 'Victoire des loups' : 'Victoire du village', '', 1800).then(() => {
      $('#end').classList.add('show');
      Cards.revealAll($('#endCards'), x.roles);
    });
  }, 1200);
  $('#btnAgain').style.display = host ? '' : 'none';
  $('#endWait').style.display = host ? 'none' : '';
}
$('#btnAgain').onclick = () => net.toHost({ t: 'restart' });

// ====================== Affichage 2D ======================
const canvas = document.createElement('canvas');
canvas.id = 'scene';
$('#view').appendChild(canvas);
const renderer = new Renderer2D(canvas);
let started = false, last = performance.now();
renderer.load(); // on charge le village dès l'ouverture

function init2D() {
  if (started) return;
  started = true;
  renderer.load().then(() => requestAnimationFrame(loop));
}
function pull() { pullT = 2.4; }

// ---------- Joystick tactile : il apparaît sous le doigt ----------
const stick = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
const stickEl = document.createElement('div');
stickEl.id = 'stick';
stickEl.innerHTML = '<div id="knob"></div>';
$('#game').appendChild(stickEl);
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
canvas.style.touchAction = 'none';
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || stick.id !== null) return;
  document.body.classList.add('touch');
  stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; stick.dx = stick.dy = 0;
  stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; stickEl.style.display = 'block';
  $('#knob').style.transform = '';
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.x0, dy = e.clientY - stick.y0;
  const d = Math.hypot(dx, dy), max = 50;
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  stick.dx = d > 8 ? dx / max : 0; stick.dy = d > 8 ? dy / max : 0;
  $('#knob').style.transform = `translate(${dx}px, ${dy}px)`;
});
const endStick = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.dx = stick.dy = 0; stickEl.style.display = 'none'; };
canvas.addEventListener('pointerup', endStick);
canvas.addEventListener('pointercancel', endStick);

// ====================== Commandes ======================
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.key.toLowerCase());
  if (!S.phase || S.phase === 'lobby' || S.phase === 'home') return;
  const k = e.key.toLowerCase();
  const a = currentActions().find((x) => x.key.toLowerCase() === k);
  if (a) { a.run(); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

const canMove = () => (S.phase === 'jour' || S.phase === 'nuit') && !S.inHouse && !$('#picker').classList.contains('show');
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function currentActions() {
  const me = S.byId.get(S.me);
  if (!me || !(S.phase === 'jour' || S.phase === 'nuit')) return [];
  const acts = [];
  if (!me.alive) return acts;
  const night = S.phase === 'nuit';
  if (S.inHouse) return [{ key: 'E', label: 'Sortir', run: () => net.toHost({ t: 'house' }) }];
  // loup : dévorer
  if (night && S.role === 'loup-garou') {
    let best = null, bd = RANGE.kill;
    for (const p of S.players) {
      if (!p.alive || p.id === S.me || S.allies.includes(p.id) || p.inHouse) continue;
      const q = S.poses.get(p.id); if (!q) continue;
      const d = dist(S.pos, q);
      if (d < bd) { bd = d; best = p; }
    }
    const left = Math.max(0, S.killReadyAt - performance.now());
    if (best) acts.push({ key: 'E', label: left > 0 ? `Dévorer <span class="cd">${Math.ceil(left / 1000)} s</span>` : 'Dévorer', cls: 'wolf', disabled: left > 0, run: () => left <= 0 && net.toHost({ t: 'kill', target: best.id }) });
  }
  const h = HOUSES[me.house];
  if (!acts.length && dist(S.pos, h.door) < RANGE.house) acts.push({ key: 'E', label: 'Entrer chez moi', run: () => net.toHost({ t: 'house' }) });
  if (!acts.length && !night && dist(S.pos, BELL) < RANGE.bell) acts.push({ key: 'E', label: "Donner l'alerte au puits", run: () => net.toHost({ t: 'bell' }) });
  if (S.bodies.some((b) => dist(S.pos, b) < RANGE.report)) acts.push({ key: 'R', label: 'Signaler le corps', run: () => net.toHost({ t: 'report' }) });
  if (night && S.role === 'voyante' && !S.seenTonight) acts.push({ key: 'V', label: 'Sonder un joueur', run: () => openPicker('Quelle carte veux-tu découvrir ?', (id) => net.toHost({ t: 'see', target: id })) });
  if (night) acts.push({ key: 'L', label: S.lantern ? 'Éteindre la lanterne' : 'Allumer la lanterne', run: () => { S.lantern = !S.lantern; net.toHost({ t: 'lantern', on: S.lantern }); sfx.click(); } });
  return acts;
}

let lastActs = '';
function renderActions() {
  const acts = currentActions();
  const sig = acts.map((a) => a.key + a.label + a.disabled).join('|');
  if (sig === lastActs) return;
  lastActs = sig;
  const el = $('#actions');
  el.innerHTML = '';
  for (const a of acts) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || '');
    b.innerHTML = `<kbd>${a.key}</kbd> ${a.label}`;
    b.disabled = !!a.disabled;
    b.onclick = () => a.run();
    el.appendChild(b);
  }
}

// ====================== Boucle ======================
let sendT = 0, hudT = 0;
const PHASE_NAMES = { pioche: 'Distribution', jour: 'Jour', nuit: 'Nuit', 'reunion-revel': 'Réunion', 'reunion-debat': 'Débat', 'reunion-vote': 'Vote', 'reunion-verdict': 'Verdict', chasseur: 'Le chasseur', fin: 'Fin' };
const smooth = new Map();

function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t = now / 1000;
  const me = S.byId.get(S.me);
  const alive = me?.alive;

  // déplacement
  let dx = 0, dz = 0;
  if (canMove()) {
    if (keys.has('z') || keys.has('w') || keys.has('arrowup')) dz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dz += 1;
    if (keys.has('q') || keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
    if (stick.id !== null) { dx += stick.dx; dz += stick.dy; }
  }
  const len = Math.hypot(dx, dz);
  S.moving = len > 0.05;
  if (S.moving) {
    const sp = SPEED * (alive ? 1 : 1.25) * dt * Math.min(1, len) / len;
    if (alive) [S.pos.x, S.pos.z] = step(S.pos.x, S.pos.z, dx * sp, dz * sp);
    else { S.pos.x = Math.max(20, Math.min(1650, S.pos.x + dx * sp)); S.pos.z = Math.max(100, Math.min(900, S.pos.z + dz * sp)); }
    S.f = dirFrom(dx, dz);
  }
  sendT -= dt;
  if (sendT <= 0 && S.me && S.phase !== 'lobby') {
    sendT = 0.1;
    net.toHost({ t: 'mv', x: Math.round(S.pos.x), z: Math.round(S.pos.z), f: S.f, m: S.moving ? 1 : 0 });
  }

  // jour / nuit, recul de la caméra aux changements de phase
  nightF += ((S.phase === 'nuit' ? 1 : 0) - nightF) * Math.min(1, dt * 0.9);
  pullT = Math.max(0, pullT - dt);
  const pk = pullT > 0 ? Math.sin(Math.min(1, pullT / 2.4) * Math.PI) : 0;
  const night = nightF > 0.5;

  // personnages
  const meDead = me && !me.alive;
  const walkers = [];
  S.players.forEach((p, i) => {
    const isMe = p.id === S.me;
    const q = S.poses.get(p.id) || { x: S.pos.x, z: S.pos.z, f: 0, m: 0, lan: 1, inH: 0 };
    let sm = smooth.get(p.id);
    if (!sm) { sm = { x: q.x, z: q.z }; smooth.set(p.id, sm); }
    if (isMe) { sm.x = S.pos.x; sm.z = S.pos.z; }
    else { sm.x += (q.x - sm.x) * Math.min(1, dt * 12); sm.z += (q.z - sm.z) * Math.min(1, dt * 12); }
    const inH = isMe ? S.inHouse : !!q.inH;
    const ghost = !p.alive;
    if (inH || (ghost && !meDead)) return;
    const moving = isMe ? S.moving : !!q.m;
    renderer.tick(p.id, moving, dt);
    const ally = S.role === 'loup-garou' && S.allies.includes(p.id);
    const hr = host?.solo && S.showRoles && !isMe ? host.players.get(p.id)?.role : null;
    walkers.push({
      id: p.id, x: sm.x, z: sm.z, dir: isMe ? S.f : (q.f ?? 0), skin: renderer.skinId(p.skin ?? i), ghost,
      lantern: night && !ghost, lanternLit: isMe ? S.lantern : !!q.lan,
      color: p.color,
      label: (!night || isMe || ally || ghost) ? (hr ? `${p.name} · ${ROLES[hr].name}` : p.name) : null,
      labelColor: ally && night ? '#e79bb4' : null,
    });
  });
  const bodies = S.bodies.map((b) => { const i = S.players.findIndex((p) => p.id === b.id); return { x: b.x, z: b.z, skin: renderer.skinId(S.players[i]?.skin ?? i) }; });
  const litHouses = new Set(S.players.filter((p) => p.inHouse).map((p) => p.house));
  const focus = S.phase.startsWith('reunion') || S.phase === 'chasseur' ? { x: PLACE.x, z: PLACE.z + 30 } : S.pos;
  renderer.draw({
    walkers, bodies, nightF, pull: pk, focus, myId: S.me, litHouses, t, dt, meDead,
    lightR: S.role === 'petite-fille' ? 380 : 260,
  });

  // interface
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.2;
    const left = Math.max(0, S.endsAt - performance.now());
    const sec = Math.ceil(left / 1000);
    $('#timer').textContent = S.endsAt && S.phase !== 'fin' ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '';
    $('#phaseName').textContent = PHASE_NAMES[S.phase] || '';
    $('#dayNum').textContent = S.day ? `Jour ${S.day}` : '';
    $('#inside').classList.toggle('show', S.inHouse && (S.phase === 'jour' || S.phase === 'nuit'));
    renderActions();
  }
  requestAnimationFrame(loop);
}

$('#btnExit').onclick = () => net.toHost({ t: 'house' });
