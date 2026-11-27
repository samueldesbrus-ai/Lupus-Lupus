// Lupus Lupus — point d'entrée : écrans, réception des messages, rendu 3D, commandes.
import * as THREE from 'three';
import { Net } from './net.js';
import { Host } from './host.js';
import { ROLES, SPECIALS, cardUrl } from './roles.js';
import { Village } from './village.js';
import { Character } from './character.js';
import { Cards } from './cards.js';
import { sfx } from './audio.js';
import { collide, HOUSES, PLACE, BELL, BOARD, dirFrom } from './layout.js';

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

// Réglage de la caméra (mode test)
const camPanel = document.createElement('div');
camPanel.id = 'camPanel';
camPanel.innerHTML = `<label>Plongée <input type="range" id="camElev" min="20" max="80" step="1"><span id="camElevV"></span></label>
  <label>Distance <input type="range" id="camDist" min="9" max="28" step="0.5"><span id="camDistV"></span></label>`;
$('#game').appendChild(camPanel);
function syncCam() {
  $('#camElev').value = Math.round(CAM.elev * 180 / Math.PI);
  $('#camDist').value = CAM.dist;
  $('#camElevV').textContent = $('#camElev').value + '°';
  $('#camDistV').textContent = CAM.dist;
}
camPanel.addEventListener('input', () => {
  CAM.elev = +$('#camElev').value * Math.PI / 180;
  CAM.dist = +$('#camDist').value;
  localStorage.setItem('lupus-cam-elev', $('#camElev').value);
  localStorage.setItem('lupus-cam-dist', CAM.dist);
  syncCam();
});
camPanel.addEventListener('keydown', (e) => e.stopPropagation());

function renderTestBox(m) {
  testBox.style.display = m.solo ? '' : 'none';
  $('#btnCopy').style.display = m.solo ? 'none' : '';
  nextBtn.style.display = m.solo ? 'block' : 'none';
  camPanel.style.display = m.solo ? 'flex' : 'none';
  syncCam();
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
  if (village) S.players.forEach((p) => village.setLit(p.house, p.inHouse));
  if (prev !== m.phase) enterPhase(m.phase, prev);
  else if (m.phase.startsWith('reunion')) renderReunion();
}

const REASONS = { matin: 'Le village se réveille.', corps: 'Un corps a été découvert !', cloche: 'La cloche a sonné !' };
const CAUSES = { loup: 'Dévoré(e) par les loups cette nuit.', chasseur: 'Touché(e) par la flèche du chasseur.', parti: 'A quitté le village.', vote: 'Éliminé(e) par le village.' };

function enterPhase(ph, prev) {
  const me = S.byId.get(S.me);
  if (ph === 'pioche') {
    show('game');
    init3D();
    resetFigs();
    S.known = new Map();
    S.votes = new Map();
    S.killReadyAt = 0;
    const h = HOUSES[me.house];
    S.pos = { x: h.door.x, z: h.door.z };
    village.setOwners(S.players);
    $('#mycard img').src = cardUrl(S.role);
    $('#mycard').style.display = 'block';
    const al = $('#allies');
    if (S.role === 'loup-garou' && S.allies.length) {
      al.style.display = 'block';
      al.textContent = 'Ta meute : ' + S.allies.map((id) => S.byId.get(id)?.name).join(', ');
    } else al.style.display = 'none';
    Cards.drawRole(S.role, ROLES[S.role].name, ROLES[S.role].power);
    toast(`Ta maison a la porte de ta couleur.`, 6000);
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
    village.ring = 1;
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

// ====================== 3D ======================
let renderer, scene, camera, village, clock, myLight, lights = [];
const figs = new Map(), corpses = new Map();
const camPos = new THREE.Vector3(0, 40, 50), camLook = new THREE.Vector3();
let pullT = 0, nightF = 0;

function init3D() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('#view').appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
  village = new Village(scene);
  myLight = new THREE.PointLight('#ffc77a', 0, 10, 1.4);
  scene.add(myLight);
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight('#ffc77a', 0, 7, 1.6); scene.add(l); lights.push(l); }
  resize();
  addEventListener('resize', resize);
  clock = new THREE.Clock();
  renderer.setAnimationLoop(loop);
}
function resize() {
  if (!renderer) return;
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

function resetFigs() {
  for (const f of figs.values()) scene.remove(f.root);
  for (const f of corpses.values()) scene.remove(f.root);
  figs.clear(); corpses.clear();
  S.players.forEach((p, i) => {
    const hr = host?.solo && S.showRoles && p.id !== S.me ? host.players.get(p.id)?.role : null;
    const f = new Character(p.color, hr ? `${p.name} · ${ROLES[hr].name}` : p.name, 'villageois03', { xray: p.id === S.me });
    scene.add(f.root);
    figs.set(p.id, f);
  });
}

function pull() { pullT = 2.4; }

// Caméra : angle de plongée et distance (réglables en mode test).
const CAM = {
  elev: (+localStorage.getItem('lupus-cam-elev') || 50) * Math.PI / 180,
  dist: +localStorage.getItem('lupus-cam-dist') || 15,
};
window.__cam = CAM;

// Luminosité d'un personnage : pleine le jour, la nuit seulement près d'une lanterne.
const lanterns = [];
function lightAt(p, t) {
  if (nightF < 0.01) return 1;
  let b = 0.22;
  for (const [x, z, r] of lanterns) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < r) b += (1 - d / r) * 1.1;
  }
  return 1 + (Math.min(1, b) - 1) * nightF;
}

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
    let best = null, bd = 2.2;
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
  if (!acts.length && dist(S.pos, h.door) < 2.4) acts.push({ key: 'E', label: 'Entrer chez moi', run: () => net.toHost({ t: 'house' }) });
  if (!acts.length && !night && dist(S.pos, BELL) < 2.6) acts.push({ key: 'E', label: 'Sonner la cloche', run: () => net.toHost({ t: 'bell' }) });
  if (S.bodies.some((b) => dist(S.pos, b) < 2.8)) acts.push({ key: 'R', label: 'Signaler le corps', run: () => net.toHost({ t: 'report' }) });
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
const tmp = new THREE.Vector3();
let sendT = 0, hudT = 0;
const PHASE_NAMES = { pioche: 'Distribution', jour: 'Jour', nuit: 'Nuit', 'reunion-revel': 'Réunion', 'reunion-debat': 'Débat', 'reunion-vote': 'Vote', 'reunion-verdict': 'Verdict', chasseur: 'Le chasseur', fin: 'Fin' };

function loop() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  const me = S.byId.get(S.me);
  const alive = me?.alive;

  // déplacement
  let dx = 0, dz = 0;
  if (canMove()) {
    if (keys.has('z') || keys.has('w') || keys.has('arrowup')) dz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dz += 1;
    if (keys.has('q') || keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
  }
  const len = Math.hypot(dx, dz);
  S.moving = len > 0;
  if (len) {
    const sp = (alive ? 5.4 : 7) * dt / len;
    let nx = S.pos.x + dx * sp, nz = S.pos.z + dz * sp;
    if (alive) [nx, nz] = collide(nx, nz);
    else { nx = Math.max(BOARD.minX, Math.min(BOARD.maxX, nx)); nz = Math.max(BOARD.minZ, Math.min(BOARD.maxZ, nz)); }
    S.pos.x = nx; S.pos.z = nz;
    S.f = dirFrom(dx, dz);
  }
  sendT -= dt;
  if (sendT <= 0 && S.me && S.phase !== 'lobby') {
    sendT = 0.1;
    net.toHost({ t: 'mv', x: S.pos.x, z: S.pos.z, f: S.f, m: S.moving ? 1 : 0 });
  }

  // jour / nuit
  const nightTarget = S.phase === 'nuit' ? 1 : 0;
  nightF += (nightTarget - nightF) * Math.min(1, dt * 0.9);
  village.setNight(nightF);
  village.update(dt, t);
  const night = nightF > 0.5;

  // lanternes allumées (pour éclairer les personnages)
  lanterns.length = 0;
  for (const p of S.players) {
    const f = figs.get(p.id); if (!f || !p.alive) continue;
    const q = S.poses.get(p.id);
    const isMe = p.id === S.me;
    if (isMe ? (S.lantern && !S.inHouse) : (q && q.lan && !q.inH)) {
      lanterns.push([f.root.position.x, f.root.position.z, isMe ? (S.role === 'petite-fille' ? 12 : 7.5) : 4.5]);
    }
  }

  // personnages
  const meDead = me && !me.alive;
  let li = 0;
  const others = [];
  for (const p of S.players) {
    const f = figs.get(p.id); if (!f) continue;
    const isMe = p.id === S.me;
    const q = S.poses.get(p.id) || { x: S.pos.x, z: S.pos.z, f: 1, m: 0, lan: 1, inH: 0 };
    if (isMe) { f.root.position.x = S.pos.x; f.root.position.z = S.pos.z; }
    else {
      f.root.position.x += (q.x - f.root.position.x) * Math.min(1, dt * 12);
      f.root.position.z += (q.z - f.root.position.z) * Math.min(1, dt * 12);
    }
    const inH = isMe ? S.inHouse : !!q.inH;
    const ghost = !p.alive;
    f.root.visible = !inH && (!ghost || meDead);
    if (ghost) f.setGhost(true);
    const lan = night && !ghost && (isMe ? S.lantern : !!q.lan);
    if (f.lanternOn !== lan) f.setLantern(lan);
    const ally = S.role === 'loup-garou' && S.allies.includes(p.id);
    f.label.visible = !ghost && (!night || ally || isMe) && f.root.visible;
    f.ring.visible = !night && !ghost;
    f.brightness = lightAt(f.root.position, t);
    f.animate(dt, t, isMe ? S.moving : !!q.m, isMe ? S.f : q.f, CAM.elev);
    if (lan && f.root.visible && !isMe) others.push([dist(S.pos, f.root.position), f]);
  }
  // corps
  const bodyIds = new Set(S.bodies.map((b) => b.id));
  for (const [id, c] of corpses) if (!bodyIds.has(id)) { scene.remove(c.root); corpses.delete(id); }
  for (const b of S.bodies) {
    if (corpses.has(b.id)) continue;
    const p = S.byId.get(b.id);
    const c = new Character(p?.color || '#ccc', p?.name || '');
    c.setDead(true);
    c.root.position.set(b.x, 0, b.z);
    c.f = b.f || 1;
    c.label.visible = false;
    c.ring.visible = false;
    scene.add(c.root);
    corpses.set(b.id, c);
  }
  for (const c of corpses.values()) { c.brightness = lightAt(c.root.position, t); c.animate(dt, t, 0, c.f, CAM.elev); }

  // lumières des lanternes
  const myFig = figs.get(S.me);
  if (myFig && night && S.lantern && alive && !S.inHouse) {
    myFig.lanternWorld(tmp);
    myLight.position.copy(tmp);
    const big = S.role === 'petite-fille';
    myLight.distance = big ? 17 : 10;
    myLight.intensity = (big ? 26 : 16) * nightF * (0.92 + Math.sin(t * 17) * 0.05);
  } else myLight.intensity = 0;
  others.sort((a, b) => a[0] - b[0]);
  lights.forEach((l, i) => {
    const o = others[i];
    if (o && o[0] < 22) { o[1].lanternWorld(l.position); l.intensity = 7 * nightF; } else l.intensity = 0;
  });

  // caméra
  const focus = S.phase.startsWith('reunion') || S.phase === 'chasseur' ? { x: PLACE.x, z: PLACE.z + 1 } : S.pos;
  pullT = Math.max(0, pullT - dt);
  const pk = pullT > 0 ? Math.sin(Math.min(1, pullT / 2.4) * Math.PI) : 0;
  const D = S.phase.startsWith('reunion') ? CAM.dist + 4 : CAM.dist;
  const near = [focus.x, Math.sin(CAM.elev) * D, focus.z + Math.cos(CAM.elev) * D];
  const far = [0, 40, 40];
  const want = new THREE.Vector3(near[0] + (far[0] - near[0]) * pk, near[1] + (far[1] - near[1]) * pk, near[2] + (far[2] - near[2]) * pk);
  const lookW = new THREE.Vector3(focus.x * (1 - pk), 1.2, (focus.z - 0.5) * (1 - pk) - 2 * pk);
  camPos.lerp(want, Math.min(1, dt * 3));
  camLook.lerp(lookW, Math.min(1, dt * 3.5));
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // interface
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.2;
    const left = Math.max(0, S.endsAt - performance.now());
    const s = Math.ceil(left / 1000);
    $('#timer').textContent = S.endsAt && S.phase !== 'fin' ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
    $('#phaseName').textContent = PHASE_NAMES[S.phase] || '';
    $('#dayNum').textContent = S.day ? `Jour ${S.day}` : '';
    $('#inside').classList.toggle('show', S.inHouse && (S.phase === 'jour' || S.phase === 'nuit'));
    renderActions();
  }
  if (!NORENDER) renderer.render(scene, camera);
}

$('#btnExit').onclick = () => net.toHost({ t: 'house' });
