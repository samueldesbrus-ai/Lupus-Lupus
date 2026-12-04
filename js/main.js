// Mala Luna — point d'entrée : écrans, réception des messages, rendu 2D, commandes.
import { Net } from './net.js?v=20261204142616';
import { Host } from './host.js?v=20261204142616';
import { ROLES, SPECIALS, cardUrl } from './roles.js?v=20261204142616';
import { Renderer2D, ambiance } from './render2d.js?v=20261204142616';
import { Voix, hearing } from './voix.js?v=20261204142616';
import { openGuide, guideFirstTime, introFirstOpen, coach, keyOr, confirmBox, confirmOpen, teach, teachOpen } from './guide.js?v=20261204142616';
import { Cards } from './cards.js?v=20261204142616';
import { sfx, audio } from './audio.js?v=20261204142616';
import { CARTE } from './carte.js?v=20261204142616';
import { HOUSES, PLACE, BELL, RANGE, SPEED, MAP, step, dirFrom, describe, riverX, onBridge, STATIONS, STATION_RANGE } from './world2d.js?v=20261204142616';

const $ = (s) => document.querySelector(s);
const net = new Net();
let host = null;
const amAdmin = () => !!host || (!!S.me && S.hostId === S.me);   // hôte sur téléphone, ou créateur de la salle sur serveur

const VILLAGERS = [['01-Basile', 'Basile'], ['02-Alma', 'Alma'], ['03-Idris', 'Idris'], ['04-Jeanne', 'Jeanne'], ['05-Milo', 'Milo'], ['06-Naya', 'Naya'],
  ['07-Eloi', 'Éloi'], ['08-Rosa', 'Rosa'], ['09-Sacha', 'Sacha'], ['10-Ines', 'Inès'], ['11-Abel', 'Abel'], ['12-Maelle', 'Maëlle']].map(([id, name]) => ({ id, name }));
const S = {
  me: null, hostId: null, role: null, allies: [], phase: 'home', players: [], byId: new Map(),
  endsAt: 0, day: 0, bodies: [], extra: {}, votes: new Map(), known: new Map(),
  killReadyAt: 0, seenTonight: false, lantern: true, inHouse: false,
  pos: { x: 0, z: 0 }, f: 0, moving: false, poses: new Map(), settings: null, lobbyPlayers: [],
  hour: 6.6, reunionHour: 9, sel: null, lunge: null, bubbles: new Map(), myTasks: new Set(), quest: null,
};
window.__S = S; // debug
window.__dbg = { get hour() { return S.hour; }, get pull() { return pullT; }, setHour(h) { S.forceHour = h; }, get S() { return S; }, get net() { return net; }, get host() { return host; } };
let pullT = 0;

// ====================== Écrans ======================
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  document.body.classList.toggle('ingame', id === 'game');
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
  forgetRoom();
  alert("Impossible de joindre l'hôte : il a quitté la partie ou n'a plus de réseau.");
  location.href = location.pathname + (net.local ? '?local=1' : '');
};
net.onStatus = (txt) => { if (S.phase === 'home') $('#homeMsg').textContent = txt; };
net.onReconnecting = (on) => { $('#reco').classList.toggle('show', on); };
net.onReconnected = () => net.toHost({ t: 'hello', name: localStorage.getItem('lupus-name') || 'Anonyme' });

// Salle en cours, mémorisée sur l'appareil : si l'appli est fermée ou rechargée, on propose d'y revenir.
function rememberRoom(code) { try { localStorage.setItem('mala-room', JSON.stringify({ code, at: Date.now() })); } catch {} }
function forgetRoom() { try { localStorage.removeItem('mala-room'); } catch {} }
(() => {
  let r = null;
  try { r = JSON.parse(localStorage.getItem('mala-room') || 'null'); } catch {}
  if (!r || Date.now() - r.at > 3 * 3600e3 || net.local) return;
  const b = document.createElement('button');
  b.id = 'btnResume'; b.className = 'btn';
  b.textContent = `Revenir dans la salle ${r.code}`;
  b.onclick = () => { $('#code').value = r.code; $('#btnJoin').click(); };
  $('#btnCreate').before(b);
})();

// Première ouverture sur cet appareil : la cinématique, tout de suite (pas besoin de passer par « ? »).
if (!NORENDER) setTimeout(introFirstOpen, 400);

$('#btnCreate').onclick = async () => {
  const name = myName(); if (!name) return;
  $('#homeMsg').textContent = 'Création de la salle…';
  for (let i = 0; i < 4; i++) {
    try {
      if (net.server) {                       // la partie tourne sur le serveur de parties
        await net.create(Net.makeCode());
        rememberRoom(net.code);
        net.toHost({ t: 'hello', name });
        return;
      }
      await net.host(Net.makeCode());
      host = new Host(net);
      net.toHost({ t: 'hello', name });
      return;
    } catch (e) { console.warn(e); }
  }
  $('#homeMsg').textContent = 'Impossible de créer la salle. Vérifie ta connexion.';
};

// ---------- Mode test : seul avec des bots ----------
// Le lien public (GitHub Pages) n'a pas le mode bots ; ta version de test (artifact, githack, local) l'a.
// Sur le lien public, ajoute ?atelier à l'adresse pour le retrouver.
const TEST_MODE = !/\.github\.io$|\.workers\.dev$/.test(location.hostname) || new URLSearchParams(location.search).has('atelier');
const soloBtn = document.createElement('button');
soloBtn.id = 'btnSolo';
soloBtn.className = 'btn ghost';
soloBtn.textContent = 'Tester seul avec des bots';
if (TEST_MODE) $('#btnCreate').after(soloBtn);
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
  $('#btnJoin').disabled = true;
  try {
    await net.join(code);
    rememberRoom(code);
    net.toHost({ t: 'hello', name });
    setTimeout(() => { if (S.phase === 'home') $('#homeMsg').textContent = "Pas de réponse : vérifie le code."; }, 5000);
  } catch (e) {
    console.warn(e);
    if (e && e.type === 'unavailable-id') $('#homeMsg').textContent = 'Tu es déjà dans cette salle sur un autre onglet ou appareil.';
    else if (e && (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error')) $('#homeMsg').textContent = 'Pas de connexion au serveur. Vérifie ton réseau.';
    else { $('#homeMsg').textContent = net.server ? 'Salle introuvable. Vérifie le code.' : "Salle introuvable. Vérifie le code, et que l'hôte a bien le jeu ouvert à l'écran (pas en arrière-plan)."; forgetRoom(); $('#btnResume')?.remove(); }
    $('#btnJoin').disabled = false;
  }
};
$('#btnRename').onclick = () => { const n = $('#lobbyName').value.trim(); if (n) { net.toHost({ t: 'rename', name: n }); try { localStorage.setItem('lupus-name', n); } catch {} } };
$('#lobbyName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnRename').click(); });
$('#code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnJoin').click(); });

// ====================== Salon ======================
const DUR_LABELS = { jour: 'Jour (s)', nuit: 'Nuit (s)', debat: 'Débat (s)', vote: 'Vote (s)' };

for (const b of document.querySelectorAll('.btnHelp')) b.onclick = () => openGuide();
let guideShown = false;
function renderLobby(m) {
  if (!guideShown && !net.soloMode) { guideShown = true; setTimeout(guideFirstTime, 600); }
  S.phase = 'lobby';
  S.hostId = m.host;
  S.settings = m.settings;
  S.lobbyPlayers = m.players;
  show('lobby');
  const isHost = amAdmin();
  $('#hostHint').style.display = isHost && !net.soloMode && !net.server ? '' : 'none';
  $('#lobbyCode').textContent = m.code;
  renderTestBox(m);
  $('#lobbyCount').textContent = `(${m.players.length}/12)`;
  // choix du villageois : les têtes libres sont cliquables, celles déjà prises sont grisées
  const mine = m.players.find((p) => p.id === S.me);
  const takenBy = new Map(m.players.map((p) => [p.skin, p]));
  $('#skinPick').innerHTML = VILLAGERS.map((v, i) => {
    const t = takenBy.get(i), me = t && t.id === S.me;
    const name = v.name;
    return `<button class="skin ${me ? 'me' : t ? 'taken' : ''}" data-i="${i}" ${t && !me ? 'disabled' : ''} title="${esc(t ? (me ? 'Toi' : `Pris par ${t.name}`) : name)}">
      <span class="pt" style="background-image:url('${BASE}assets/sprites/${v.id}/repos.webp')"></span><span class="nm">${esc(t && !me ? t.name : name)}</span></button>`;
  }).join('');
  $('#skinPick').querySelectorAll('.skin:not([disabled])').forEach((b) => { b.onclick = () => { net.toHost({ t: 'skin', skin: +b.dataset.i }); sfx.click(); }; });
  if (mine && document.activeElement !== $('#lobbyName')) $('#lobbyName').value = mine.name;
  $('#lobbyPlayers').innerHTML = m.players.map((p) =>
    `<li data-id="${p.id}"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${p.id === S.me ? ' (toi)' : ''}${p.id === m.host ? '<span class="host">hôte</span>' : ''}${p.bot ? '<span class="host">bot</span>' : ''}${p.off ? '<span class="host off">reconnexion…</span>' : ''}</li>`).join('');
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
  // sur téléphone : menu de partage (WhatsApp, SMS…) ; sinon copie dans le presse-papiers
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    navigator.share({ title: 'Mala Luna', text: `Rejoins ma partie de Mala Luna (salle ${net.code}) :`, url }).catch(() => {});
    return;
  }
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
    case 'rtc': voix.signal(m.from, m.d); return;
    case 'refused': alert(m.why); location.reload(); return;
    case 'lobby': $('#end').classList.remove('show'); Cards.clear(); return renderLobby(m);
    case 'you':
      S.role = m.role; S.allies = m.allies.filter((id) => id !== S.me);
      return;
    case 'state': return onState(m);
    case 'poses':
      for (const [id, x, z, f, mv, lan, inH, alive, w] of m.p) {
        const old = S.poses.get(id);
        if (old && old.inH !== inH && id !== S.me && (S.phase === 'jour' || S.phase === 'nuit')) {   // une porte claque dans le village
          const H = HOUSES[S.byId.get(id)?.house ?? 0], h = H.door;
          renderer.openDoor(H.id, performance.now() / 1000);
          audio.play('porte-ouvre', { x: h.x, z: h.z, range: 650, vol: 0.7 });
          setTimeout(() => audio.play('porte-ferme', { x: h.x, z: h.z, range: 650, vol: 0.7 }), 600);
        }
        // vitesse estimée entre deux positions reçues : on prolonge le mouvement en attendant la suivante
        const now = performance.now();
        let vx = 0, vz = 0;
        if (old && mv && !inH) {
          const dtp = (now - old.t) / 1000;
          if (dtp > 0.03 && dtp < 0.6) { vx = (x - old.x) / dtp; vz = (z - old.z) / dtp; const sp = Math.hypot(vx, vz); if (sp > 420) { vx *= 420 / sp; vz *= 420 / sp; } }
        }
        S.poses.set(id, { x, z, f, m: mv, lan, inH, alive, w, t: now, vx, vz });
      }
      return;
    case 'tp': S.pos.x = m.x; S.pos.z = m.z; return;
    case 'votes': S.votes = new Map(m.votes); sfx.vote(); return renderReunion();
    case 'seen':
      S.seenTonight = true;
      S.known.set(m.id, m.role);
      Cards.reveal(m.role, m.name, 'Vision de la voyante : toi seule vois cette carte.', 3200);
      return;
    case 'hunt':
      S.huntLeft = m.left;
      if (m.left === 0) toast('La meute est repue : plus de chasse cette nuit.', 3500);
      else if (m.of > 1 && m.left < m.of) toast(`Encore ${m.left} victime possible cette nuit pour la meute.`, 3500);
      return;
    case 'killed':
      S.killReadyAt = performance.now() + m.cooldown; sfx.bite();
      S.lunge = { x0: S.pos.x, z0: S.pos.z, x1: m.x, z1: m.z, t: 0 };
      return;
    case 'cry': if (m.by !== S.me) { sfx.howl(m.x, m.z); toast(`Un cri déchire la nuit, ${m.where}…`, 4200); } return;
    case 'shoved':
      S.push = { dx: m.dx, dz: m.dz, t: 0 };
      if (m.out) S.lantern = false;
      renderer.shake = 0.5;
      try { navigator.vibrate?.(120); } catch {}
      toast(m.out ? `💥 ${m.by} t'a bousculé(e) : ta lanterne s'est éteinte !` : `💥 ${m.by} t'a bousculé(e) !`, 2800);
      return;
    case 'shoveRes':
      if (m.ok) {
        S.bump = { dx: m.x - S.pos.x, dz: m.z - S.pos.z, t: 0 };
        toast(m.out ? `💥 Tu as bousculé ${m.name} : sa lanterne s'est éteinte !` : `💥 Tu as bousculé ${m.name} !`, 2400);
      } else {
        S.shoveAt = 0;   // raté : pas d'attente, on peut réessayer
        toast(`Raté : ${m.why}.`, 2200);
      }
      return;
    case 'fx':
      if (m.k === 'vie') renderer.burst(m.x, m.z + 40, 30, ['#86dab0', '#fae8c4', '#a187b5']);
      if (m.k === 'bouscule') { audio.play('bouscule', { x: m.x, z: m.z, range: 600 }); renderer.burst(m.x, m.z + 40, 14, ['#fae8c4', '#dc9b46', '#a187b5']); renderer.shock(m.x, m.z); }
      return;
    case 'spied': {
      const who = m.inside.length ? `${m.inside.join(', ')} ${m.inside.length > 1 ? 'sont' : 'est'} à l'intérieur.` : 'Personne à l\'intérieur.';
      toast(`Par la fenêtre de ${m.owners.join(' et ')} : ${who}`, 5200);
      return;
    }
    case 'revived':
      S.pos = { x: m.x, z: m.z }; S.lantern = true;
      toast('Une lueur verte… La sorcière t\'a ramené(e) à la vie !', 5000);
      return;
    case 'captain':
      S.captain = m.id;
      toast(m.id === S.me ? 'Tu es élu(e) capitaine : ton vote comptera double.' : `${m.name} est élu(e) capitaine.`, 4000);
      sfx.bell();
      return;
    case 'clue': {
      tableau('place-jour', 'Le colporteur a parlé', `« ${m.text} »`, 6500);
      S.bubbles.set('colporteur', { text: m.text, t: performance.now() + 6500, dur: 26 });
      S.peddlerTalk = performance.now() + 32000;
      const d = document.createElement('div'); d.innerHTML = `<b>Le colporteur</b> ${esc(m.text)}`; $('#rChatLog').appendChild(d);
      chatLine(`<b>Le colporteur</b> ${esc(m.text)}`, 'sys');
      sfx.bell();
      return;
    }
    case 'sabotage':
      toast(`Quelqu'un a saboté le poste « ${m.label} » (${describe(m.x, m.z)}) ! La commande recule.`, 5000);
      audio.play('bouscule', { x: m.x, z: m.z, range: 2500, vol: 0.9 });
      renderer.burst(m.x, m.z + 30, 18, ['#893748', '#52366d', '#dc9b46']);
      return;
    case 'devoured': sfx.bite(); toast('Tu as été dévoré(e)… Tu erres désormais en fantôme.', 5000); return;
    case 'death':
      S.known.set(m.id, m.role);
      Cards.reveal(m.role, m.name, m.cause === 'chasseur' ? 'Touché(e) par la flèche du chasseur.' : 'A quitté le village.', 2800);
      return;
    case 'toast': toast(m.text); return;
    case 'chat': {
      S.bubbles.set(m.from, { text: m.text, t: performance.now() });
      const log = $('#rChatLog');
      const d = document.createElement('div');
      if (m.dead) d.className = 'dead';
      d.innerHTML = `<b>${esc(m.name)}</b> ${esc(m.text)}`;
      log.appendChild(d); while (log.children.length > 60) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
      const pc = S.byId.get(m.from)?.color;
      chatLine(`<b style="color:${pc && m.from !== S.me ? pc : 'inherit'}">${m.from === S.me ? 'Toi' : esc(m.name)}</b> ${esc(m.text)}`, m.from === S.me ? 'me' : m.dead ? 'dead' : '');
      if (m.from !== S.me) { sfx.click(); if (!chatIsOpen()) $('#btnChat').classList.add('unread'); }
      return;
    }
  }
}

function onState(m) {
  const prev = S.phase;
  S.phase = m.phase;
  if (prev !== m.phase) S.sel = null;
  S.captain = m.captain;
  if (!m.quest) S.myTasks = new Set();
  if (m.quest && !S.quest && m.phase === 'jour') setTimeout(() => { if (S.quest && S.phase === 'jour') colporteurLesson(false); }, 3700);
  S.quest = m.quest;
  S.bell = m.bell || null;
  if (S.bell) S.bellOpenAt = performance.now() + Math.max(0, S.bell.openIn);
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
    if (wasIn !== S.inHouse) { renderer.openDoor(HOUSES[me.house].id, performance.now() / 1000); audio.play('porte-ouvre', { vol: 0.8 }); setTimeout(() => audio.play('porte-ferme', { vol: 0.75 }), 650); }
  }
  if (prev !== m.phase && !started && m.phase !== 'lobby' && m.phase !== 'pioche' && me && S.role) {
    // On revient dans une partie déjà lancée (appli rechargée) : on remonte l'écran de jeu sans l'animation de pioche.
    S.rejoining = true;
    enterPhase('pioche', prev);
    S.rejoining = false;
    Cards.clear();
    toast('Te revoilà au village !', 3000);
    enterPhase(m.phase, 'rejoint');
    return;
  }
  if (prev !== m.phase) enterPhase(m.phase, prev);
  else if (m.phase.startsWith('reunion')) renderReunion();
}

// La commande du colporteur, expliquée pas à pas la première fois (et sur demande : toucher la barre de commande).
function colporteurLesson(force) {
  const t = document.body.classList.contains('touch');
  const wolf = S.role === 'loup-garou';
  return teach('colporteur', {
    icon: 'ico-lettre',
    title: 'La commande du colporteur',
    intro: "Aujourd'hui, un marchand passe au village. Si vous remplissez sa commande <b>avant la nuit</b>, il vous dira ce qu'il a vu : <b>un indice sur les loups</b>.",
    steps: [
      { img: ['ui/obj-bol', 'ui/obj-buches', 'ui/obj-sac', 'ui/obj-panier'], html: "Va à un <b>poste</b> : le puits, le billot, le moulin ou le séchoir d'herbes. Une <b>flèche verte</b> au bord de l'écran montre le plus proche." },
      { img: 'ui/obj-jeton', html: `Sur place, ${t ? 'touche le bouton du poste' : 'appuie sur <kbd>E</kbd>'}, puis frappe <b>3 fois</b> quand l'aiguille passe dans le <b>vert</b>.` },
      { img: 'ui/obj-panier', html: "Chacun ne compte <b>qu'une fois par poste</b> : changez de poste et répartissez-vous. La barre en haut montre où en est la commande." },
      wolf
        ? { img: 'ui/ico-patte', html: "<b>Tu es loup :</b> au poste, tu peux <b>saboter en douce</b>. Le poste est bloqué un moment… mais si on te voit faire, tu es grillé." }
        : { img: 'ui/ico-oeil', html: "Ouvre l'œil : un loup peut <b>saboter</b> un poste. Qui traînait près du puits quand il s'est bloqué ?" },
    ],
  }, force);
}

const REASONS = { matin: 'Le village se réveille.', corps: 'Un corps a été découvert !', cloche: 'La cloche a sonné !' };
const CAUSES = { poison: 'Empoisonné(e) pendant la nuit.', loup: 'Dévoré(e) par les loups cette nuit.', chasseur: 'Touché(e) par la flèche du chasseur.', parti: 'A quitté le village.', vote: 'Éliminé(e) par le village.' };

function enterPhase(ph, prev) {
  const me = S.byId.get(S.me);
  closeChat();
  if (ph === 'pioche') {
    S.usedLife = S.usedDeath = false; S.captain = null;
    show('game');
    $('#rChatLog').innerHTML = '';
    $('#chatLog').querySelectorAll('div').forEach((d) => d.remove());
    init2D();
    renderer.anim.clear();
    S.known = new Map();
    S.votes = new Map();
    S.killReadyAt = 0;
    const h = HOUSES[me.house];
    S.pos = { x: h.door.x, z: h.door.z + 14 };
    S.hour = 6.6;
    $('#mycard img').src = cardUrl(S.role);
    $('#mycard').style.display = 'block';
    const al = $('#allies');
    if (S.role === 'loup-garou' && S.allies.length) {
      al.style.display = 'block';
      al.textContent = 'Ta meute : ' + S.allies.map((id) => S.byId.get(id)?.name).join(', ');
    } else al.style.display = 'none';
    if (!S.rejoining) Cards.drawRole(S.role, ROLES[S.role].name, ROLES[S.role].power);
    if (S.rejoining) return;
    const mates = S.players.filter((p) => p.house === me.house && p.id !== S.me).map((p) => p.name);
    setTimeout(() => coach('role', 'ico-oeil', `Ta carte de rôle est <b>secrète</b> : ne la montre à personne. Touche-la en bas à gauche pour relire ton pouvoir.`, 9000), 6500);
    toast(`Ta chaumière est ${describe(h.door.x, h.door.z)}${mates.length ? ` (avec ${mates.join(', ')})` : ''}. Une flèche t'y ramène à la tombée du jour.`, 7000);
  }
  if (ph !== 'pioche' && ph !== 'reunion-debat' && ph !== 'reunion-vote') Cards.flush();
  if (ph === 'jour') {
    pull();
    sfx.rooster();
    if (prev === 'pioche') Cards.clear();
    if (prev === 'pioche') tableau('prairie', 'Premier jour', 'Le soleil se lève sur le village. Parmi vous, des loups…');
    else if (S.quest) tableau('rue-jour', 'Le colporteur est au village', "Remplissez sa commande avant la nuit (eau, bois, grain, herbes) : il dira ce qu'il a vu…", 3400);
    else tableau('place-jour', 'Le jour se lève', `Jour ${S.day} : au travail, et ouvrez l'œil.`);
    setTimeout(() => coach('jour', 'ico-parole', `<b>C'est le jour.</b> Promène-toi (${keyOr('ZQSD', 'joystick')}), discute (💬) et observe qui va où. La <b>cloche</b> 🔔 de la place convoque le conseil : une fois par jour, une fois par joueur.`, 10000), 2800);
  }
  if (ph === 'nuit') {
    pull();
    sfx.howl();
    S.seenTonight = false;
    S.lantern = true;
    tableau('chemin', 'La nuit tombe', S.role === 'loup-garou' ? 'La lune est pleine. À toi de chasser.' : "Rentre vite, ou garde ta lanterne allumée…", 2600);
    if (me?.alive) setTimeout(() => S.role === 'loup-garou'
      ? coach('nuit-loup', 'ico-patte', `<b>Tu es loup-garou.</b> Approche un villageois isolé et dévore-le (${keyOr('E', 'bouton « Dévorer »')}). Une seule victime par nuit pour la meute. Ne te fais pas voir !`, 10000)
      : coach('nuit', 'ico-porte', `<b>La nuit tombe.</b> Suis la flèche jusqu'à ta porte et entre (${keyOr('E', 'bouton « Entrer chez moi »')}) : chez toi, tu es à l'abri des loups.`, 10000), 3000);
  }
  if (ph === 'reunion-revel') {
    sfx.bell();
    const x = S.extra;
    S.reunionHour = prev === 'nuit' ? 6.4 : S.hour;
    S.sel = null;
    const sub = x.reason === 'corps' && x.by ? `${x.by} a trouvé un corps !` : x.reason === 'cloche' && x.by ? `${x.by} a sonné la cloche.` : REASONS[x.reason];
    tableau(x.reason === 'matin' ? 'puits' : x.reason === 'corps' ? 'foret' : 'rue-soir', x.reason === 'matin' ? "L'aube" : 'Au conseil !', sub, 2000);
    for (const d of x.deaths || []) {
      S.known.set(d.id, d.role);
      Cards.reveal(d.role, d.name, CAUSES[d.cause] || '', 2400);
    }
    if (!x.deaths?.length && x.reason === 'matin') toast("Personne n'est mort cette nuit.");
  }
  if (ph === 'reunion-debat') coach('debat', 'ico-parole', `<b>Débat :</b> écrivez dans le chat qui vous soupçonnez et pourquoi. Le vote arrive juste après.`, 8000);
  if (ph === 'reunion-vote') coach('vote', 'ico-vote', `<b>Vote :</b> touche le portrait de ton suspect, puis confirme. Le plus désigné quitte le village et sa carte est révélée.`, 9000);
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
  document.body.classList.toggle('reunion-on', ph.startsWith('reunion') || ph === 'chasseur');
  $('#chatWho').textContent = ph.startsWith('reunion') || ph === 'chasseur' ? 'Tout le village t\'entend' : S.byId.get(S.me)?.alive === false ? 'Seuls les fantômes t\'entendent' : 'Seuls tes voisins t\'entendent';
  renderReunion();
}

// ====================== Conseil dans la halle ======================
const BASE = document.documentElement.dataset.base || '';
const sheetUrl = (p) => `${BASE}assets/sprites/${renderer.skinId(p.skin ?? S.players.indexOf(p))}/repos.webp`;
const icon = (k) => `${BASE}assets/ui/ico-${k}.webp`;
const STAGES = { 'reunion-election': ['Élisez votre capitaine : son vote comptera double', 'vote'], 'reunion-revel': ['Révélations…', 'aube'], 'reunion-debat': ['Débattez : qui ment ?', 'parole'], 'reunion-vote': ['Choisis un suspect, puis confirme', 'vote'], 'reunion-verdict': ['Verdict', 'vote'], chasseur: ['Le chasseur tire…', 'oeil'] };

function renderReunion() {
  if (!S.phase.startsWith('reunion') && S.phase !== 'chasseur') return;
  const me = S.byId.get(S.me);
  const voted = S.votes.has(S.me);
  const election = S.phase === 'reunion-election';
  const canVote = (S.phase === 'reunion-vote' || election) && me?.alive && !voted;
  const [stage, ic] = STAGES[S.phase] || ['', 'vote'];
  $('#rStage').textContent = canVote || !voted || !(S.phase === 'reunion-vote' || election) ? stage : 'Ton galet est posé. On attend les autres…';
  $('#rIcon').src = icon(S.phase === 'reunion-revel' && S.extra.reason === 'cloche' ? 'cloche' : ic);
  const tally = new Map();
  for (const [voter, target] of S.votes) {
    if (!tally.has(target)) tally.set(target, []);
    tally.get(target).push(voter);
  }
  const n = S.players.length;
  const portrait = innerWidth < innerHeight;
  $('#rSeats').innerHTML = S.players.map((p, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const x = 50 + Math.cos(a) * (portrait ? 38 : 40), y = 52 + Math.sin(a) * (portrait ? 40 : 37);
    const role = !p.alive ? S.known.get(p.id) : null;
    const cls = ['seat', p.alive ? '' : 'dead', canVote && p.alive && (election || p.id !== S.me) ? 'votable' : '', p.id === S.captain && p.alive ? 'cap' : '', (S.sel === p.id && !voted) || S.votes.get(S.me) === p.id ? 'sel' : '',
      p.id === S.me ? 'me' : '', S.phase === 'reunion-verdict' && S.extra.out === p.id ? 'out' : ''].join(' ');
    const peb = (tally.get(p.id) || []).map((vid) => `<span class="pebble" title="${esc(S.byId.get(vid)?.name)}" style="background:${S.byId.get(vid)?.color}"></span>`).join('');
    return `<div class="${cls}" data-id="${p.id}" style="left:${x}%;top:${y}%"><div class="pt" style="background-image:url('${sheetUrl(p)}')"></div>${role ? `<img class="card" src="${cardUrl(role)}" alt="">` : ''}<div class="nm">${esc(p.name)}</div><div class="pebbles">${peb}</div></div>`;
  }).join('');
  $('#rSeats').querySelectorAll('.seat.votable').forEach((el) => { el.onclick = () => { S.sel = el.dataset.id; sfx.click(); renderReunion(); }; });
  const conf = $('#btnConfirm'), skip = $('#btnSkip');
  conf.style.display = (S.phase === 'reunion-vote' || election) && me?.alive ? '' : 'none';
  skip.style.display = S.phase === 'reunion-vote' && me?.alive ? '' : 'none';
  conf.disabled = !canVote || !S.sel;
  conf.textContent = voted ? 'Vote confirmé' : S.sel ? `${election ? 'Élire' : 'Confirmer'} : ${S.byId.get(S.sel)?.name}` : election ? 'Choisis ton capitaine' : 'Confirmer le vote';
  conf.onclick = () => { if (canVote && S.sel) { net.toHost({ t: election ? 'elect' : 'vote', target: S.sel }); sfx.vote(); } };
  skip.disabled = !canVote;
  skip.textContent = `S'abstenir${tally.get('skip') ? ` (${tally.get('skip').length})` : ''}`;
  skip.onclick = () => canVote && net.toHost({ t: 'vote', target: 'skip' });
}
addEventListener('resize', () => renderReunion());

// ====================== Tableaux de récit ======================
let tbDone = null;
function tableau(img, title, sub, ms = 2300) {
  if (NORENDER) return Promise.resolve();
  const el = $('#tableau'), card = el.querySelector('.tb-card');
  if (tbDone) tbDone();
  el.querySelector('img').src = `${BASE}assets/recit/${img}.webp`;
  el.querySelector('.tb-title').textContent = title;
  el.querySelector('.tb-sub').textContent = sub || '';
  el.classList.add('show');
  card.animate([{ transform: 'translateY(60px) rotate(-4deg) scale(0.86)', opacity: 0 }, { transform: 'translateY(0) rotate(-1deg) scale(1)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'both' });
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'both' });
  return new Promise((res) => {
    let closed = false;
    const close = () => {
      if (closed) return; closed = true; tbDone = null;
      card.animate([{ transform: 'translateY(0) rotate(-1deg)', opacity: 1 }, { transform: 'translateY(-40px) rotate(2deg) scale(0.95)', opacity: 0 }], { duration: 380, fill: 'both' });
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'both' }).onfinish = () => { el.classList.remove('show'); res(); };
    };
    tbDone = close;
    el.onclick = close;
    setTimeout(close, ms);
  });
}

// ====================== Intérieur de la chaumière ======================
let inSig = '';
function renderInside() {
  const el = $('#inside');
  const showIt = S.inHouse && (S.phase === 'jour' || S.phase === 'nuit');
  el.classList.toggle('show', showIt);
  if (!showIt) { inSig = ''; return; }
  const me = S.byId.get(S.me);
  const day = S.hour > 6.8 && S.hour < 19.6;
  el.classList.toggle('day', day);
  const mates = S.players.filter((p) => p.alive && p.house === me.house && (p.id === S.me || S.poses.get(p.id)?.inH));
  const hh = Math.floor(S.hour % 24);
  const sig = mates.map((p) => p.id).join() + day + hh;
  if (sig === inSig) return;
  inSig = sig;
  $('#inPeople').innerHTML = mates.map((p) => `<div class="in-person ${p.id === S.me ? 'me' : ''}" style="background-image:url('${sheetUrl(p)}')"><span>${esc(p.name)}</span></div>`).join('');
  const others = mates.filter((p) => p.id !== S.me).map((p) => p.name);
  $('#inTitle').textContent = day ? 'Chez toi' : 'Au coin du feu';
  $('#inText').textContent = (day
    ? `Il est ${hh} h. La porte est close ; dehors, le village vit sans toi.`
    : `Il est ${hh} h. Volets clos, le feu crépite. Aucun loup ne peut t'atteindre ici… mais tu ne vois rien du dehors.`)
    + (others.length ? ` Avec toi : ${others.join(', ')}.` : ' Tu es seul(e).');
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
    tableau(x.winner === 'loups' ? 'loup' : 'rue-jour', x.winner === 'loups' ? 'Victoire des loups' : 'Victoire du village', x.winner === 'loups' ? 'La meute règne désormais sur le village.' : 'Le dernier loup est démasqué. Le village respire.', 3200).then(() => {
      $('#end').classList.add('show');
      Cards.revealAll($('#endCards'), x.roles);
    });
  }, 1200);
  $('#btnAgain').style.display = amAdmin() ? '' : 'none';
  $('#endWait').style.display = amAdmin() ? 'none' : '';
}
$('#btnAgain').onclick = () => net.toHost({ t: 'restart' });

// ====================== Affichage 2D ======================
const canvas = document.createElement('canvas');
canvas.id = 'scene';
$('#view').appendChild(canvas);
const renderer = new Renderer2D(canvas);
window.__R = renderer;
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
// Graphismes allégés (mémorisé) et compteur d'images (touche F ou ?fps)
const GFX_KEY = 'lupus-gfx-low';
try { $('#gfxLow').checked = localStorage.getItem(GFX_KEY) === '1'; } catch {}
renderer.setLow($('#gfxLow').checked);
$('#gfxLow').onchange = () => { renderer.setLow($('#gfxLow').checked); try { localStorage.setItem(GFX_KEY, $('#gfxLow').checked ? '1' : '0'); } catch {} };
if (new URLSearchParams(location.search).has('fps')) $('#fps').classList.add('show');
let fpsN = 0, fpsT = 0, fpsV = 0;

// Discussion : la fenêtre reste ouverte jusqu'à ce qu'on la ferme (✕, 💬, Échap), qu'on fasse une action
// (bousculer, entrer, sonner…) ou que la phase change. Envoyer un message ne la ferme pas.
const chatIsOpen = () => $('#chatBox').classList.contains('show');
function openChat(focus = true) {
  if (!S.me || S.phase === 'home') return;
  $('#chatBox').classList.add('show');
  $('#btnChat').classList.remove('unread');
  const log = $('#chatLog'); log.scrollTop = log.scrollHeight;
  if (focus) $('#chatIn').focus();
}
function closeChat() {
  if (!chatIsOpen()) return;
  $('#chatBox').classList.remove('show');
  $('#chatIn').blur();
}
$('#btnChat').onclick = () => (chatIsOpen() ? closeChat() : openChat());
$('#chatClose').onclick = closeChat;
$('#chatBar').onsubmit = (e) => {
  e.preventDefault();
  const v = $('#chatIn').value.trim();
  if (v) { net.toHost({ t: 'chat', text: v }); $('#chatIn').value = ''; $('#chatIn').focus(); return; }
  $('#chatIn').blur();   // Entrée sur un message vide : on rend la main au clavier pour se déplacer, la fenêtre reste ouverte
};
$('#chatIn').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeChat(); } });
function chatLine(html, cls) {
  const log = $('#chatLog');
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const d = document.createElement('div');
  if (cls) d.className = cls;
  d.innerHTML = html;
  log.appendChild(d);
  while (log.querySelectorAll('div').length > 50) log.querySelector('div').remove();
  if (atEnd) log.scrollTop = log.scrollHeight;
}

addEventListener('keydown', (e) => {
  if (mini.on && e.target.tagName !== 'INPUT') { if (e.key.toLowerCase() === 'e' || e.key === ' ') { miniHit(); e.preventDefault(); } if (e.key === 'Escape') closeMini(); return; }
  if (e.key === 'Enter' && e.target.tagName !== 'INPUT' && S.phase && S.phase !== 'home' && S.phase !== 'lobby' && !teachOpen() && !confirmOpen()) { openChat(); e.preventDefault(); return; }
  if (e.key === 'Escape' && chatIsOpen() && e.target.tagName !== 'INPUT') { closeChat(); return; }
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.key.toLowerCase());
  if (e.key.toLowerCase() === 'f') $('#fps').classList.toggle('show');
  if (!S.phase || S.phase === 'lobby' || S.phase === 'home') return;
  if (confirmOpen() || teachOpen() || document.getElementById('guide')?.classList.contains('show')) return;
  const k = e.key.toLowerCase();
  const a = currentActions().find((x) => x.key.toLowerCase() === k);
  if (a) { closeChat(); a.run(); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

const canMove = () => (S.phase === 'jour' || S.phase === 'nuit') && !S.inHouse && !$('#picker').classList.contains('show') && !mini.on;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function currentActions() {
  const me = S.byId.get(S.me);
  if (!me || !(S.phase === 'jour' || S.phase === 'nuit')) return [];
  const acts = [];
  if (!me.alive) return acts;
  const night = S.phase === 'nuit';
  if (S.inHouse) return [{ key: 'E', label: 'Sortir', icon: 'porte', run: () => net.toHost({ t: 'house' }) }];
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
    if (best && S.huntLeft === 0) acts.push({ key: 'E', icon: 'patte', label: 'Repu pour cette nuit', cls: 'wolf', disabled: true, run: () => {} });
    else if (best) acts.push({ key: 'E', icon: 'patte', label: left > 0 ? `Dévorer <span class="cd">${Math.ceil(left / 1000)} s</span>` : 'Dévorer', cls: 'wolf', disabled: left > 0, run: () => left <= 0 && net.toHost({ t: 'kill', target: best.id }) });
  }
  const h = HOUSES[me.house];
  if (!acts.length && dist(S.pos, h.door) < RANGE.house) acts.push({ key: 'E', icon: 'porte', label: 'Entrer chez moi', run: () => net.toHost({ t: 'house' }) });
  if (!acts.length && !night && dist(S.pos, BELL) < RANGE.bell) {
    // une cloche par journée pour tout le village, une par joueur et par partie, pas avant 30 s de journée
    const b = S.bell || {};
    const wait = Math.ceil(Math.max(0, (S.bellOpenAt || 0) - performance.now()) / 1000);
    const why = b.used?.includes(S.me) ? 'Tu as déjà sonné la cloche' : b.rung ? "Cloche déjà sonnée aujourd'hui" : wait > 0 ? `Cloche dans <span class="cd">${wait} s</span>` : '';
    acts.push({ key: 'E', icon: 'cloche', label: why || 'Sonner la cloche (conseil)', disabled: !!why, run: async () => {
      if (why || S.bellAsking) return;
      S.bellAsking = true;
      const ok = await confirmBox('ico-cloche', 'Convoquer le conseil ?', "Sonner la cloche réunit <b>tout le village</b> à la halle pour débattre et voter.<br>Une seule cloche par journée, et <b>une seule fois pour toi</b> dans toute la partie.", 'Sonner la cloche', 'Annuler');
      S.bellAsking = false;
      if (ok) net.toHost({ t: 'bell' });
    } });
  }
  if (S.phase === 'jour' && S.quest && !S.quest.ok && me.alive) {
    const st = STATIONS.find((s) => dist(S.pos, s) < STATION_RANGE);
    if (st) {
      const left = Math.max(0, (S.quest.broken[st.id] || 0) - Date.now());
      if (left > 0) acts.push({ key: 'E', icon: null, label: `Poste saboté (${Math.ceil(left / 1000)} s)`, disabled: true, run: () => {} });
      else if (!S.myTasks.has(st.id) || S.role === 'loup-garou') acts.push({ key: 'E', img: `assets/ui/obj-${st.obj}.webp`, label: `${st.label}${S.myTasks.has(st.id) ? '' : ' (commande)'}`, run: () => openMini(st) });
      else acts.push({ key: 'E', label: 'Déjà fait ici : essaie un autre poste', disabled: true, run: () => {} });
    }
  }
  if (S.phase === 'jour' || S.phase === 'nuit') {
    let near = null, nd = 85;
    for (const p of S.players) {
      if (!p.alive || p.id === S.me || p.inHouse) continue;
      const q = S.poses.get(p.id); if (!q || q.inH) continue;
      const d = dist(S.pos, q); if (d < nd) { nd = d; near = p; }
    }
    const cd = Math.max(0, (S.shoveAt || 0) - performance.now());
    if (near && !S.coachShove) { S.coachShove = true; coach('bousculer', 'ico-patte', `<b>Bousculer</b> (${keyOr('B', 'bouton « Bousculer »')}) : tu pousses ton voisin d'un bon mètre. <b>La nuit, sa lanterne s'éteint.</b> Une fois toutes les 6 s.`, 8000); }
    if (near) acts.push({ key: 'B', label: cd ? `Bousculer <span class="cd">${Math.ceil(cd / 1000)} s</span>` : `Bousculer ${esc(near.name)}`, disabled: cd > 0,
      run: () => { if (cd) return; S.shoveAt = performance.now() + 6000; net.toHost({ t: 'shove', target: near.id }); } });
  }
  if (S.bodies.some((b) => dist(S.pos, b) < RANGE.report)) acts.push({ key: 'R', icon: 'parole', label: 'Signaler le corps', run: () => net.toHost({ t: 'report' }) });
  // joueur vivant, dehors, le plus proche
  const nearest = (R) => {
    let best = null, bd = R;
    for (const p of S.players) {
      if (!p.alive || p.id === S.me) continue;
      const q = S.poses.get(p.id); if (!q || q.inH) continue;
      const d = dist(S.pos, q); if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  if (night && S.role === 'voyante' && !S.seenTonight) {
    const t = nearest(150);
    acts.push(t ? { key: 'V', icon: 'oeil', label: `Sonder ${esc(t.name)}`, run: () => net.toHost({ t: 'see', target: t.id }) }
      : { key: 'V', icon: 'oeil', label: 'Approche-toi de quelqu\'un pour le sonder', disabled: true, run: () => {} });
  }
  if (night && S.role === 'petite-fille') {
    let hi = -1, hd = 170;
    HOUSES.forEach((H, i) => { const d = dist(S.pos, H.door); if (d < hd) { hd = d; hi = i; } });
    if (hi >= 0) {
      const owners = S.players.filter((p) => p.house === hi).map((p) => p.name);
      acts.push({ key: 'V', icon: 'oeil', label: `Épier chez ${esc(owners.join(' et ') || 'personne')}`, run: () => net.toHost({ t: 'spy', house: hi }) });
    }
  }
  if (night && S.role === 'sorciere') {
    const body = S.bodies.find((b) => b.cause === 'loup' && dist(S.pos, b) < RANGE.report);
    if (body && !S.usedLife) acts.push({ key: 'V', icon: 'potion', label: `Potion de vie : ranimer ${esc(S.byId.get(body.id)?.name || '')}`, run: () => { S.usedLife = true; net.toHost({ t: 'potion', kind: 'vie' }); } });
    else if (!S.usedDeath) {
      const t = nearest(95);
      if (t) acts.push({ key: 'V', icon: 'potion', cls: 'wolf', label: `Potion de mort sur ${esc(t.name)}`, run: () => { S.usedDeath = true; net.toHost({ t: 'potion', kind: 'mort', target: t.id }); } });
    }
  }
  if (night && !S.wolfMe) acts.push({ key: 'L', icon: 'lanterne', label: S.lantern ? 'Éteindre la lanterne' : 'Allumer la lanterne', run: () => { S.lantern = !S.lantern; net.toHost({ t: 'lantern', on: S.lantern }); sfx.click(); } });
  return acts;
}

let lastActs = '';
function renderActions() {
  const acts = S.inHouse ? [] : currentActions();
  const sig = acts.map((a) => a.key + a.label + a.disabled).join('|');
  if (sig === lastActs) return;
  lastActs = sig;
  const el = $('#actions');
  el.innerHTML = '';
  for (const a of acts) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || '');
    b.innerHTML = `${a.icon ? `<img class="ai" src="${icon(a.icon)}" alt="">` : a.img ? `<img class="ai" src="${BASE}${a.img}" alt="">` : ''}<kbd>${a.key}</kbd> ${a.label}`;
    b.disabled = !!a.disabled;
    b.onclick = () => { closeChat(); a.run(); };
    el.appendChild(b);
  }
}

// ====================== Mini-jeu des postes ======================
// Une aiguille va et vient : il faut frapper 3 fois quand elle passe dans la zone verte.
const mini = { on: false };
$('#quest').addEventListener('click', () => colporteurLesson(true));
$('#quest').insertAdjacentHTML('beforeend', '<span class="q-help" title="Comment ça marche ?">?</span>');

// Poste de la commande le plus proche, pas encore fait par moi : la flèche verte y mène.
function questTarget(me) {
  if (S.phase !== 'jour' || !S.quest || S.quest.ok || !me?.alive || S.inHouse) return null;
  let best = null, bd = Infinity;
  for (const st of STATIONS) {
    if (S.myTasks.has(st.id) || (S.quest.broken[st.id] || 0) > Date.now()) continue;
    const d = dist(S.pos, st); if (d < bd) { bd = d; best = st; }
  }
  return best;
}

function openMini(st) {
  Object.assign(mini, { on: true, st, hits: 0, t0: performance.now(), zone: 0.2 + Math.random() * 0.55, speed: 2.2 + Math.random() * 0.8 });
  $('#miniImg').src = `${BASE}assets/ui/obj-${st.obj}.webp`;
  $('#miniTitle').textContent = st.label;
  $('#miniSab').style.display = S.role === 'loup-garou' ? '' : 'none';
  $('#mini').classList.add('show');
  miniHint();
}
function miniHint() { $('#miniHint').textContent = `Frappe quand l'aiguille est dans le vert : ${mini.hits}/3`; document.querySelector('.mini-zone').style.cssText = `left:${mini.zone * 100}%;width:18%`; }
function closeMini() { mini.on = false; $('#mini').classList.remove('show'); }
function miniPos() { const t = (performance.now() - mini.t0) / 1000; return (Math.sin(t * mini.speed - Math.PI / 2) + 1) / 2; }
function miniHit() {
  if (!mini.on) return;
  const p = miniPos();
  if (p >= mini.zone && p <= mini.zone + 0.18) {
    mini.hits++;
    audio.play(mini.st.son, { vol: 0.8 });
    if (mini.hits >= 3) {
      S.myTasks.add(mini.st.id);
      net.toHost({ t: 'task', station: mini.st.id });
      toast('Bien joué : la commande avance !', 2200);
      closeMini(); return;
    }
    mini.zone = 0.05 + Math.random() * 0.75; mini.speed += 0.35;
  } else {
    mini.hits = Math.max(0, mini.hits - 1);
    const bar = document.querySelector('.mini-bar'); bar.classList.remove('miss'); void bar.offsetWidth; bar.classList.add('miss');
    sfx.click();
  }
  miniHint();
}
$('#miniHit').onclick = miniHit;
window.__mini = mini;
$('#miniQuit').onclick = closeMini;
$('#miniSab').onclick = () => { if (!mini.on) return; net.toHost({ t: 'task', station: mini.st.id, sabotage: true }); toast('Sabotage fait… éloigne-toi sans te faire remarquer.', 3000); closeMini(); };

// ====================== Boucle ======================
let sendT = 0, hudT = 0;
const PHASE_NAMES = { 'reunion-election': 'Élection', pioche: 'Distribution', jour: 'Jour', nuit: 'Nuit', 'reunion-revel': 'Conseil', 'reunion-debat': 'Débat', 'reunion-vote': 'Vote', 'reunion-verdict': 'Verdict', chasseur: 'Le chasseur', fin: 'Fin' };
const smooth = new Map();

// L'heure du village découle de l'avancée de la phase : aube → plein jour → heure dorée → crépuscule → nuit.
function targetHour() {
  if (S.forceHour !== undefined) return S.forceHour;
  const d = S.settings?.durations || { jour: 60, nuit: 90 };
  const left = Math.max(0, S.endsAt - performance.now()) / 1000;
  if (S.phase === 'jour') return 6.5 + (1 - left / d.jour) * 13.6;      // 6 h 30 → 20 h 06
  if (S.phase === 'nuit') return 20.4 + (1 - left / d.nuit) * 9.3;       // 20 h 24 → 5 h 42
  if (S.phase === 'pioche') return 6.6;
  if (S.phase.startsWith('reunion') || S.phase === 'chasseur') return S.reunionHour;
  if (S.phase === 'fin') return S.extra.winner === 'loups' ? 23.5 : 9.5;
  return 10;
}
const PHASE_ICON = (h) => (S.phase.startsWith('reunion') ? 'vote' : h >= 5.3 && h < 8 ? 'aube' : h >= 19.6 || h < 5.3 ? 'lune' : 'aube');

function loop(now) {
  // pas plus de 60 images par seconde (les écrans à 120 Hz doublaient le travail)
  if (now - last < 15.5) { requestAnimationFrame(loop); return; }
  renderer.adapt(now - last);
  fpsN++;
  if (now - fpsT > 1000) {
    fpsV = Math.round((fpsN * 1000) / (now - fpsT)); fpsN = 0; fpsT = now;
    if ($('#fps').classList.contains('show')) $('#fps').textContent = `${fpsV} img/s · dessin ${(renderer.drawMs || 0).toFixed(1)} ms\n${renderer.cv.width}×${renderer.cv.height} · qualité ${Math.round(renderer.q * 100)} %${renderer.low ? ' · allégé' : ''}`;
    // trop lent même en qualité réduite : on passe en graphismes allégés
    if (S.phase === 'jour' || S.phase === 'nuit') {
      if (fpsV < 24 && renderer.q < 0.3 && !renderer.low) { renderer.setLow(true); $('#gfxLow').checked = true; toast('Graphismes allégés activés pour plus de fluidité.', 3500); }
    }
  }
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t = now / 1000;
  const me = S.byId.get(S.me);
  const alive = me?.alive;
  const myPose = S.poses.get(S.me);
  S.wolfMe = !!(myPose && myPose.w);

  // heure (rejoint la cible en douceur, en tournant dans le bon sens)
  let dh = ((targetHour() - S.hour + 36) % 24) - 12;
  S.hour = (S.hour + dh * Math.min(1, dt * (Math.abs(dh) > 3 ? 0.8 : 3)) + 24) % 24;
  const amb = ambiance(S.hour);

  audio.listen(S.pos.x, S.pos.z);
  if (mini.on) {
    if (S.phase !== 'jour' || !S.quest || S.quest.ok || S.inHouse) closeMini();
    else document.querySelector('.mini-needle').style.left = `${miniPos() * 100}%`;
  }

  // déplacement
  let dx = 0, dz = 0;
  if (canMove() && !S.lunge) {
    if (keys.has('z') || keys.has('w') || keys.has('arrowup')) dz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dz += 1;
    if (keys.has('q') || keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
    if (stick.id !== null) { dx += stick.dx; dz += stick.dy; }
  }
  const len = Math.hypot(dx, dz);
  S.moving = len > 0.05;
  if (S.bump && !S.push && !S.lunge) {   // élan de celui qui bouscule : un petit pas vers l'autre, puis retour
    const B = S.bump; B.t += dt / 0.22;
    const L = Math.hypot(B.dx, B.dz) || 1, k = Math.min(1, B.t), v = Math.cos(k * Math.PI) * 150 * dt;
    [S.pos.x, S.pos.z] = step(S.pos.x, S.pos.z, (B.dx / L) * v, (B.dz / L) * v);
    S.f = dirFrom(B.dx, B.dz);
    if (k >= 1) S.bump = null;
  }
  if (S.push) {   // on vient d'être bousculé : on recule d'environ 110 px
    const P = S.push; P.t += dt / 0.36;
    const k = Math.min(1, P.t), v = (1 - k) * 610 * dt;
    [S.pos.x, S.pos.z] = step(S.pos.x, S.pos.z, P.dx * v, P.dz * v);
    S.moving = true;
    if (k >= 1) S.push = null;
  } else if (S.lunge) {   // bond du loup sur sa proie
    const L = S.lunge; L.t += dt / 0.24;
    const k = Math.min(1, L.t), e = 1 - (1 - k) ** 3;
    S.pos.x = L.x0 + (L.x1 - L.x0) * e; S.pos.z = L.z0 + (L.z1 - L.z0) * e;
    S.f = dirFrom(L.x1 - L.x0, L.z1 - L.z0); S.moving = true;
    if (k >= 1) S.lunge = null;
  } else if (S.moving) {
    const sp = SPEED * (alive ? (S.wolfMe ? 1.4 : 1) : 1.25) * dt * Math.min(1, len) / len;
    if (alive) [S.pos.x, S.pos.z] = step(S.pos.x, S.pos.z, dx * sp, dz * sp);
    else { S.pos.x = Math.max(20, Math.min(MAP.w - 20, S.pos.x + dx * sp)); S.pos.z = Math.max(60, Math.min(MAP.h - 20, S.pos.z + dz * sp)); }
    S.f = dirFrom(dx, dz);
  }
  sendT -= dt;
  if (sendT <= 0 && S.me && S.phase !== 'lobby') {
    sendT = 0.1;
    const mv = { t: 'mv', x: Math.round(S.pos.x), z: Math.round(S.pos.z), f: S.f, m: S.moving ? 1 : 0 };
    const sig = mv.x + ',' + mv.z + ',' + mv.f + ',' + mv.m, now = performance.now();
    // on n'envoie que si on a bougé (ou une fois par seconde) : moins de trafic, utile pour le serveur gratuit
    if (sig !== S.lastMv || now - (S.lastMvAt || 0) > 1000) { S.lastMv = sig; S.lastMvAt = now; net.toHost(mv); }
  }

  pullT = Math.max(0, pullT - dt);
  const pk = pullT > 0 ? Math.sin(Math.min(1, pullT / 2.4) * Math.PI) : 0;
  const night = amb.n > 0.5;
  const lanternOut = amb.n > 0.3;

  // personnages
  const meDead = me && !me.alive;
  const walkers = [];
  S.players.forEach((p, i) => {
    const isMe = p.id === S.me;
    const q = S.poses.get(p.id) || { x: S.pos.x, z: S.pos.z, f: 0, m: 0, lan: 1, inH: 0 };
    let sm = smooth.get(p.id);
    if (!sm) { sm = { x: q.x, z: q.z }; smooth.set(p.id, sm); }
    if (isMe) { sm.x = S.pos.x; sm.z = S.pos.z; }
    else {
      // position prévue (dernière position reçue + vitesse, au plus 0,25 s d'avance), puis lissage
      const age = q.t ? Math.min(0.25, (performance.now() - q.t) / 1000) : 0;
      const tx = q.x + (q.vx || 0) * age, tz = q.z + (q.vz || 0) * age;
      if (Math.hypot(tx - sm.x, tz - sm.z) > 320) { sm.x = tx; sm.z = tz; }   // téléportation (porte, réapparition)
      else { const k = Math.min(1, dt * 14); sm.x += (tx - sm.x) * k; sm.z += (tz - sm.z) * k; }
    }
    const inH = isMe ? S.inHouse : !!q.inH;
    const ghost = !p.alive;
    if (inH || (ghost && !meDead)) return;
    const moving = isMe ? S.moving : !!q.m;
    const dir = isMe ? S.f : (q.f ?? 0);
    const an = renderer.tick(p.id, moving, dt);
    if (an.anim === 'marche' && an.frame !== an.lastStep && (an.frame === 1 || an.frame === 5) && !ghost && !q.w) {
      const pave = ((sm.x - CARTE.place.x) / CARTE.place.rx) ** 2 + ((sm.z - CARTE.place.z) / CARTE.place.rz) ** 2 < 1 || onBridge(sm.x, sm.z);
      audio.play(pave ? 'pas-pave' : 'pas-herbe', isMe ? { vol: pave ? 0.35 : 0.5 } : { x: sm.x, z: sm.z, range: 520, vol: pave ? 0.3 : 0.45 });
    }
    an.lastStep = an.frame;
    const wolf = !!q.w && !ghost && S.phase === 'nuit';
    if (renderer.setWolf(p.id, wolf, sm.x, sm.z, dir, t)) audio.play('transfo', isMe ? { vol: 0.9 } : { x: sm.x, z: sm.z, range: 1500 });
    const ally = S.role === 'loup-garou' && S.allies.includes(p.id);
    const hr = host?.solo && S.showRoles && !isMe ? host.players.get(p.id)?.role : null;
    walkers.push({
      id: p.id, x: sm.x, z: sm.z, dir, moving, skin: renderer.skinId(p.skin ?? i), ghost,
      lantern: lanternOut && !ghost && !wolf, lanternLit: isMe ? S.lantern : !!q.lan,
      color: p.color,
      label: (!night || isMe || ally || ghost) ? (p.id === S.captain && p.alive ? '⚓ ' : '') + (hr ? `${p.name} · ${ROLES[hr].name}` : p.name) : null,
      labelColor: ally && night ? '#e79bb4' : null,
    });
  });
  const bodies = S.bodies.map((b) => { const i = S.players.findIndex((p) => p.id === b.id); return { x: b.x, z: b.z, skin: renderer.skinId(S.players[i]?.skin ?? i) }; });
  const litHouses = new Set(S.players.filter((p) => p.inHouse).map((p) => p.house));
  const focus = S.phase.startsWith('reunion') || S.phase === 'chasseur' ? { x: PLACE.x, z: PLACE.z + 30 } : S.pos;
  if (!NORENDER) renderer.draw({
    walkers, bodies, amb, pull: pk, focus, myId: S.me, litHouses, t, dt, meDead, bubbles: S.bubbles, speaking: voix.on ? voiceLevels : null,
    npc: S.quest && (S.phase === 'jour' || S.phase === 'pioche') ? { talking: performance.now() < (S.peddlerTalk || 0) } : null,
    stations: S.phase === 'jour' && S.quest && !S.quest.ok ? STATIONS.map((s) => ({ ...s, state: S.myTasks.has(s.id) ? 'done' : (S.quest.broken[s.id] || 0) > Date.now() ? 'broken' : 'todo' })) : null,
    lightR: S.role === 'petite-fille' ? 400 : 290,
    guideTo: questTarget(me),
    homeIdx: me?.house, compass: me?.alive && !S.inHouse && (S.phase === 'pioche' || (S.phase === 'nuit') || (S.phase === 'jour' && S.hour > 17.8)),
  });

  // interface
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.2;
    const left = Math.max(0, S.endsAt - performance.now());
    const sec = Math.ceil(left / 1000);
    const tm = S.endsAt && S.phase !== 'fin' ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '';
    $('#timer').textContent = tm;
    $('#rTimer').textContent = tm;
    $('#phaseName').textContent = PHASE_NAMES[S.phase] || '';
    const ic = icon(PHASE_ICON(S.hour));
    if ($('#phaseIcon').getAttribute('src') !== ic) $('#phaseIcon').src = ic;
    $('#dayNum').textContent = S.day ? `Jour ${S.day} · ${Math.floor(S.hour)} h` : '';
    renderInside();
    renderActions();
    const Q = S.quest, qel = $('#quest');
    qel.classList.toggle('show', !!Q && S.phase === 'jour');
    document.body.classList.toggle('quest-on', !!Q && S.phase === 'jour');
    if (Q) {
      qel.classList.toggle('ok', Q.ok);
      $('#questTxt').textContent = Q.ok ? 'Commande livrée : le colporteur a parlé !' : `Commande du colporteur : ${Q.done}/${Q.need}`;
      $('#questFill').style.width = `${Math.min(100, (Q.done / Q.need) * 100)}%`;
      const sig = STATIONS.map((s) => (S.myTasks.has(s.id) ? 'd' : (Q.broken[s.id] || 0) > Date.now() ? 'b' : 'o')).join('');
      if (qel.dataset.sig !== sig) {
        qel.dataset.sig = sig;
        $('#questPosts').innerHTML = STATIONS.map((s, i) => `<img class="${sig[i] === 'd' ? 'done' : sig[i] === 'b' ? 'broken' : ''}" src="${BASE}assets/ui/obj-${s.obj}.webp" title="${s.label}" alt="">`).join('');
      }
    }
    const fx = S.pos.x, fz = S.pos.z;
    let fd = 1e9; for (const [ex, ez] of CARTE.edge) fd = Math.min(fd, Math.hypot(ex - fx, ez - fz));
    const mood = !S.phase || S.phase === 'home' || S.phase === 'lobby' ? 'menu'
      : S.phase === 'fin' ? (S.extra.winner === 'loups' ? 'loups' : 'village')
      : S.phase.startsWith('reunion') || S.phase === 'chasseur' ? 'conseil'
      : amb.n > 0.55 ? 'nuit' : 'jour';
    audio.scene({ mood, n: amb.n, forest: Math.max(0, Math.min(1, 1.25 - fd / 450)), river: Math.max(0, 1 - Math.abs(fx - riverX(fz)) / 650), inside: S.inHouse });
  }
  requestAnimationFrame(loop);
}

$('#btnExit').onclick = () => { closeChat(); net.toHost({ t: 'house' }); };

// Son : tout / sans musique / muet (mémorisé)
const SOUND_LABEL = ['Son : tout', 'Son : sans musique', 'Son : coupé'];
function soundBtn() { for (const b of document.querySelectorAll('.btnSound')) { b.dataset.mode = audio.mode; b.title = SOUND_LABEL[audio.mode]; const s = b.querySelector('span'); if (s) s.textContent = SOUND_LABEL[audio.mode]; } }
for (const b of document.querySelectorAll('.btnSound')) b.onclick = (e) => { e.stopPropagation(); audio.cycleMode(); soundBtn(); };
soundBtn();

// ---------- Mise à jour automatique (app sur l'écran d'accueil) ----------
// Quand on revient sur l'app et qu'on est sur l'accueil, on regarde si une nouvelle version est en ligne.
(() => {
  const mine = (document.querySelector('script[src*="js/main.js"]')?.getAttribute('src') || '').split('v=')[1];
  if (!mine) return;
  let busy = false;
  async function check() {
    if (busy || document.visibilityState !== 'visible' || !$('#home').classList.contains('active')) return;
    busy = true;
    try {
      const r = await fetch('./index.html?check=' + Date.now(), { cache: 'no-store' });
      const m = (await r.text()).match(/js\/main\.js\?v=(\w+)/);
      if (m && m[1] !== mine) location.reload();
    } catch { /* hors ligne : on garde la version actuelle */ }
    busy = false;
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  setTimeout(check, 1500);
})();


// ====================== Vocal de proximité ======================
// vocal de proximité : proposé à tous (le joueur choisit de l'activer) ; ?novocal pour le masquer
const VOCAL = !new URLSearchParams(location.search).has('novocal');
const voix = new Voix({ send: (to, d) => net.toHost({ t: 'rtc', to, d }), iceServers: () => net.iceServers() });
const voiceLevels = new Map();
window.__dbg.voix = voix;
const vbtn = document.createElement('button');
vbtn.id = 'btnVoix'; vbtn.className = 'btn small'; vbtn.type = 'button';
document.body.appendChild(vbtn);
function voiceUI() {
  vbtn.classList.toggle('on', voix.on && !voix.muted);
  vbtn.classList.toggle('mute', voix.on && voix.muted);
  const n = voix.connectedCount();
  vbtn.innerHTML = !voix.on ? '🎙️ <span>Activer le vocal</span>'
    : voix.needTap ? '🔈 <span>Toucher pour entendre</span>'
      : voix.muted ? '🔇 <span>Micro coupé</span>' : `🎙️ <span>Micro ouvert${n ? ` · ${n}` : ''}</span>`;
  vbtn.title = voix.on ? 'Toucher pour couper / rouvrir ton micro' : 'Parler avec les joueurs proches de toi';
}
voix.onChange = voiceUI;
voiceUI();
vbtn.onclick = async () => {
  if (!voix.on) {
    vbtn.disabled = true;
    const ok = await voix.enable(S.me);
    vbtn.disabled = false;
    if (!ok) toast("Micro refusé : autorise-le dans les réglages du navigateur pour parler.", 5000);
    else toast('Vocal activé : tu entends les joueurs proches. Touche le bouton pour couper ton micro.', 4500);
    return;
  }
  if (voix.needTap) { voix.unlock(); return; }
  voix.setMuted(!voix.muted);
};

function meForVoice() {
  const me = S.byId?.get(S.me);
  return { id: S.me, x: S.pos?.x ?? 0, z: S.pos?.z ?? 0, inH: !!S.inHouse, house: me?.house, alive: me ? me.alive : true };
}
function listener(id) {
  const q = S.poses?.get(id), pl = S.byId?.get(id);
  return { id, x: q?.x ?? 0, z: q?.z ?? 0, inH: !!q?.inH, house: pl?.house, alive: pl ? pl.alive : true };
}
setInterval(() => {
  vbtn.style.display = VOCAL && S.me && S.phase !== 'home' ? 'block' : 'none';
  // une fois par appareil : on présente le vocal (quand ni l'intro ni le guide ne sont à l'écran)
  if (VOCAL && !voix.on && S.me && S.phase === 'lobby' && !document.querySelector('#intro.show, #guide.show'))
    coach('vocal', 'ico-parole', `🎙️ <b>Vocal de proximité :</b> touche le bouton micro en bas à droite. Tu entends les joueurs proches de toi, et tout le monde au conseil. <b>Mets des écouteurs !</b>`, 11000);
  if (!voix.on) return;
  // joueurs partis : on coupe
  const present = new Set((S.phase === 'lobby' ? S.lobbyPlayers : S.players)?.map((p) => p.id) || []);
  for (const id of [...voix.peers.keys()]) if (!present.has(id)) voix.forget(id);
  // volume de ma voix pour chaque auditeur
  const E = meForVoice();
  const ctx = { phase: S.phase || 'lobby', alliesOfMe: new Set(S.allies || []), meWolf: S.role === 'loup-garou' };
  const gains = new Map();
  for (const id of voix.peers.keys()) gains.set(id, hearing(E, listener(id), ctx));
  voix.apply(gains);
  // qui parle (pour les ondes au-dessus des têtes et dans le salon)
  voiceLevels.clear();
  voiceLevels.set(S.me, voix.myLevel());
  for (const [id, lv] of voix.levels()) voiceLevels.set(id, lv);
  if (S.phase === 'lobby') for (const li of document.querySelectorAll('#lobbyPlayers li[data-id]')) li.classList.toggle('talk', (voiceLevels.get(li.dataset.id) || 0) > 0.03);
}, 100);


// ---------- Écran toujours allumé pendant une salle ----------
let wakeLock = null;
async function keepAwake() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || S.phase === 'home' || wakeLock) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch { /* non pris en charge */ }
}
document.addEventListener('visibilitychange', keepAwake);
setInterval(keepAwake, 5000);
