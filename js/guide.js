// Aide aux joueurs : cinématique d'intro, guide illustré « Comment jouer », bulles d'aide au bon moment, fenêtre de confirmation.
import { audio } from './audio.js?v=20261204142616';

const BASE = document.documentElement.dataset.base || '';
const touch = () => document.body.classList.contains('touch');
const seen = (k) => { try { return localStorage.getItem('mala-aide-' + k) === '1'; } catch { return false; } };
const mark = (k) => { try { localStorage.setItem('mala-aide-' + k, '1'); } catch {} };

// ---------- Guide illustré ----------
function slides() {
  const t = touch();
  const move = t ? 'le joystick (glisse ton doigt sur l\'écran)' : 'ZQSD ou les flèches';
  const act = (k) => (t ? 'le bouton d\'action en bas' : `la touche <kbd>${k}</kbd> (ou le bouton en bas)`);
  return [
    { img: 'affiche', fit: 'cover', title: 'Bienvenue à Mala Luna',
      text: `Des <b>loups-garous</b> se cachent parmi les villageois.<br>Villageois : démasquez-les tous. Loups : dévorez jusqu'à être aussi nombreux que les villageois.` },
    { img: 'recit/place-jour', title: 'Le jour : vivre et enquêter',
      text: `Déplace-toi avec ${move}. Parle aux autres (💬), observe qui va où.<br>Certains jours, le <b>colporteur</b> passe une commande : réussis les postes (puits, bois, moulin, herbes) pour obtenir un <b>indice</b>.` },
    { img: 'recit/rue-soir', title: 'La nuit : rentre chez toi',
      text: `Quand la nuit tombe, va à ta porte et entre avec ${act('E')}. Dehors, tu risques d'être dévoré.<br>Ta lanterne éclaire… mais te rend visible.` },
    { img: 'recit/loup', title: 'Si tu es loup-garou',
      text: `La nuit, approche une victime isolée et <b>dévore-la</b> avec ${act('E')}. Une seule victime par nuit pour toute la meute (deux à partir de 3 loups).<br>Le jour, fais comme tout le monde : sabote discrètement, et mens bien au conseil.` },
    { img: 'recit/puits', title: 'Un corps ? Alerte !',
      text: `Si tu trouves un corps, <b>signale-le</b> (${t ? 'bouton' : '<kbd>R</kbd>'}) : le village se réunit.<br>La <b>cloche</b> convoque aussi le conseil, mais une seule fois par jour et une fois par joueur : garde-la pour un vrai soupçon.` },
    { img: 'recit/vote', title: 'Le conseil : débattre et voter',
      text: `On discute, on accuse, on se défend. Puis chacun vote : le plus désigné est éliminé et sa carte est révélée.<br>Ta carte de rôle est <b>secrète</b> : touche-la en bas à gauche pour relire ton pouvoir.` },
  ];
}

let gi = 0;
function el() {
  let g = document.getElementById('guide');
  if (g) return g;
  g = document.createElement('div');
  g.id = 'guide';
  g.innerHTML = `<div class="g-card"><div class="g-img"><img alt=""></div>
    <div class="g-body"><div class="g-title"></div><div class="g-text"></div>
    <div class="g-nav"><button class="btn small ghost g-skip" type="button">Passer</button><div class="g-dots"></div>
    <button class="btn g-next" type="button">Suivant</button></div></div></div>`;
  document.body.appendChild(g);
  g.querySelector('.g-skip').onclick = closeGuide;
  g.querySelector('.g-next').onclick = () => { if (gi >= slides().length - 1) closeGuide(); else showSlide(gi + 1); };
  g.addEventListener('click', (e) => { if (e.target === g) closeGuide(); });
  addEventListener('keydown', (e) => {
    if (!g.classList.contains('show')) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); g.querySelector('.g-next').click(); }
    else if (e.key === 'ArrowLeft' && gi > 0) showSlide(gi - 1);
    else if (e.key === 'Escape') closeGuide();
    e.stopPropagation();
  }, true);
  // balayage du doigt
  let x0 = null;
  g.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  g.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (dx < -50) g.querySelector('.g-next').click(); else if (dx > 50 && gi > 0) showSlide(gi - 1);
  });
  return g;
}

function showSlide(i) {
  const s = slides(), g = el();
  gi = Math.max(0, Math.min(s.length - 1, i));
  const sl = s[gi];
  const img = g.querySelector('.g-img img');
  img.src = `${BASE}assets/${sl.img}.webp`;
  g.querySelector('.g-title').textContent = sl.title;
  g.querySelector('.g-text').innerHTML = sl.text + (gi === 0 ? '<br><button class="btn small ghost g-intro" type="button">🎬 Revoir l\'intro</button>' : '');
  const bi = g.querySelector('.g-intro');
  if (bi) bi.onclick = () => { g.classList.remove('show'); playIntro().then(() => openGuide()); };
  g.querySelector('.g-dots').innerHTML = s.map((_, k) => `<span class="${k === gi ? 'on' : ''}"></span>`).join('');
  g.querySelector('.g-next').textContent = gi === s.length - 1 ? "C'est parti !" : 'Suivant';
  const card = g.querySelector('.g-card');
  card.animate([{ transform: 'translateX(30px) rotate(1deg)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,1.2,.4,1)' });
}

export function openGuide() {
  const g = el();
  g.classList.add('show');
  showSlide(0);
}
function closeGuide() { el().classList.remove('show'); mark('guide'); }

// Première fois sur cet appareil : la cinématique, puis le guide (dans le salon, pendant qu'on attend).
export function guideFirstTime() {
  if (!seen('intro')) playIntro().then(() => { if (!seen('guide')) openGuide(); });
  else if (!seen('guide')) openGuide();
}

// Toute première ouverture du jeu sur cet appareil : la cinématique se lance d'elle-même, dès l'accueil.
export function introFirstOpen() { if (!seen('intro')) playIntro(); }

// ---------- Cinématique d'intro ----------
export function playIntro() {
  mark('intro');
  return new Promise((done) => {
    let o = document.getElementById('intro');
    if (!o) {
      o = document.createElement('div');
      o.id = 'intro';
      o.innerHTML = `<video playsinline webkit-playsinline preload="auto" poster="${BASE}assets/intro-poster.webp"></video>
        <button class="btn small i-sound" type="button">🔊 Activer le son</button>
        <button class="btn small ghost i-skip" type="button">Passer ⏭</button>`;
      document.body.appendChild(o);
    }
    const v = o.querySelector('video'), bs = o.querySelector('.i-sound');
    v.src = `${BASE}assets/intro.mp4`;
    v.currentTime = 0;
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      v.pause();
      o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450 }).onfinish = () => { o.classList.remove('show'); v.removeAttribute('src'); v.load(); };
      audio.hush(false);
      removeEventListener('keydown', onKey, true);
      done();
    };
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    addEventListener('keydown', onKey, true);
    o.querySelector('.i-skip').onclick = close;
    v.onended = close;
    v.onerror = close;
    bs.style.display = 'none';
    // Le navigateur coupe le son tant qu'on n'a pas touché l'écran : un toucher sur la vidéo le rétablit
    // (et reprend au début si on n'avait vu que les premières secondes).
    const unmute = (e) => {
      if (e && e.target.closest && e.target.closest('.i-skip')) return;
      if (!v.muted || audio.mode === 2) return;
      v.muted = false;
      if (v.currentTime < 8) v.currentTime = 0;
      v.play().catch(() => {});
      bs.style.display = 'none';
    };
    bs.onclick = (e) => { e.stopPropagation(); unmute(); };
    o.onpointerdown = unmute;
    o.classList.add('show');
    audio.hush(true);
    v.muted = audio.mode === 2;   // « son : aucun » dans le jeu
    v.play().catch(() => {
      // le navigateur refuse le son sans geste récent : on lance sans le son, avec un bouton pour l'activer
      v.muted = true;
      bs.style.display = '';
      v.play().catch(close);
    });
  });
}

// ---------- Bulles d'aide (une fois par appareil et par situation) ----------
let coachT = null;
export function coach(key, icon, html, ms = 8000) {
  if (key && seen('c-' + key)) return;
  if (key) mark('c-' + key);
  let c = document.getElementById('coach');
  if (!c) {
    c = document.createElement('div');
    c.id = 'coach';
    c.innerHTML = '<img alt=""><div class="c-text"></div><button type="button" aria-label="Fermer">×</button>';
    document.body.appendChild(c);
    c.querySelector('button').onclick = () => c.classList.remove('show');
  }
  c.querySelector('img').src = `${BASE}assets/ui/${icon}.webp`;
  c.querySelector('.c-text').innerHTML = html;
  c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
  clearTimeout(coachT);
  coachT = setTimeout(() => c.classList.remove('show'), ms);
}
export const keyOr = (k, btn) => (touch() ? btn : `<kbd>${k}</kbd>`);

// ---------- Carte « Nouveau ! » : expliquer un mécanisme la première fois qu'il apparaît ----------
// steps : [{ img: 'ui/obj-bol' | ['ui/obj-bol', …], html }]. force : la rouvrir même si déjà vue (rappel).
export function teach(key, { icon, title, intro, steps, ok = 'Compris !' }, force = false) {
  if (!force && key && seen('t-' + key)) return Promise.resolve(false);
  if (key) mark('t-' + key);
  return new Promise((res) => {
    let m = document.getElementById('teach');
    if (!m) {
      m = document.createElement('div');
      m.id = 'teach';
      m.innerHTML = `<div class="tc-card"><div class="tc-tag">Nouveau !</div><img class="tc-icon" alt="">
        <div class="tc-title"></div><div class="tc-intro"></div><ol class="tc-steps"></ol>
        <button class="btn tc-ok" type="button"></button></div>`;
      document.body.appendChild(m);
    }
    m.querySelector('.tc-icon').src = `${BASE}assets/ui/${icon}.webp`;
    m.querySelector('.tc-title').textContent = title;
    m.querySelector('.tc-intro').innerHTML = intro || '';
    m.querySelector('.tc-steps').innerHTML = steps.map((st, i) => {
      const imgs = [].concat(st.img || []).map((u) => `<img src="${BASE}assets/${u}.webp" alt="">`).join('');
      return `<li style="animation-delay:${0.15 + i * 0.18}s"><span class="tc-n">${i + 1}</span><span class="tc-imgs">${imgs}</span><span class="tc-t">${st.html}</span></li>`;
    }).join('');
    m.querySelector('.tc-ok').textContent = ok;
    const done = () => { m.classList.remove('show'); removeEventListener('keydown', onKey, true); res(true); };
    const onKey = (e) => { if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); done(); } };
    m.querySelector('.tc-ok').onclick = done;
    m.onclick = (e) => { if (e.target === m) done(); };
    addEventListener('keydown', onKey, true);
    m.classList.remove('show'); void m.offsetWidth; m.classList.add('show');
  });
}
export const teachOpen = () => document.getElementById('teach')?.classList.contains('show');

// ---------- Fenêtre de confirmation ----------
export function confirmBox(icon, title, text, ok = 'Confirmer', cancel = 'Annuler') {
  return new Promise((res) => {
    let m = document.getElementById('confirm');
    if (!m) {
      m = document.createElement('div');
      m.id = 'confirm';
      m.innerHTML = `<div class="cf-card"><img alt=""><div class="cf-title"></div><div class="cf-text"></div>
        <div class="cf-btns"><button class="btn ghost cf-no" type="button"></button><button class="btn cf-yes" type="button"></button></div></div>`;
      document.body.appendChild(m);
    }
    m.querySelector('img').src = `${BASE}assets/ui/${icon}.webp`;
    m.querySelector('.cf-title').textContent = title;
    m.querySelector('.cf-text').innerHTML = text;
    m.querySelector('.cf-yes').textContent = ok;
    m.querySelector('.cf-no').textContent = cancel;
    const done = (v) => { m.classList.remove('show'); removeEventListener('keydown', onKey, true); res(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } else if (e.key === 'Enter') { e.stopPropagation(); done(true); } else e.stopPropagation(); };
    m.querySelector('.cf-yes').onclick = () => done(true);
    m.querySelector('.cf-no').onclick = () => done(false);
    m.onclick = (e) => { if (e.target === m) done(false); };
    addEventListener('keydown', onKey, true);
    m.classList.add('show');
  });
}
export const confirmOpen = () => document.getElementById('confirm')?.classList.contains('show');
