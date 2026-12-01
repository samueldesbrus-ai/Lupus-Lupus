// Cartes animées façon jeu de société : pioche, retournement, cartes de phase.
import { cardUrl } from './roles.js?v=20261201164352';
import { sfx } from './audio.js?v=20261201164352';

const stage = () => document.getElementById('cardstage');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let queue = Promise.resolve();
let gen = 0, skipNow = null;
function enqueue(fn) {
  const g = gen;
  queue = queue.then(() => (g === gen ? fn() : null)).catch((e) => console.error(e));
  return queue;
}
const holdFor = (ms, extra) => Promise.race([wait(ms), new Promise((r) => { skipNow = r; }), ...(extra ? [extra] : [])]);

function makeCard(frontHTML, extraClass = '') {
  const el = document.createElement('div');
  el.className = 'card3d ' + extraClass;
  el.innerHTML = `<div class="face back"><img src="${cardUrl('dos')}" alt=""></div><div class="face front">${frontHTML}</div>`;
  return el;
}
const roleFront = (key) => `<img src="${cardUrl(key)}" alt="">`;

const PHASE_ART = {
  nuit: `<svg viewBox="0 0 100 100"><path d="M62 18a34 34 0 1 0 22 52A28 28 0 1 1 62 18z" fill="#fff1c2"/><g fill="#fff6d6"><circle cx="22" cy="24" r="2.4"/><circle cx="80" cy="30" r="1.8"/><circle cx="30" cy="80" r="1.6"/></g></svg>`,
  jour: `<svg viewBox="0 0 100 100"><g fill="#ffe3a1">${Array.from({ length: 12 }, (_, i) => `<rect x="47" y="6" width="6" height="16" rx="3" transform="rotate(${i * 30} 50 50)"/>`).join('')}</g><circle cx="50" cy="50" r="22" fill="#ffd27f"/></svg>`,
  reunion: `<svg viewBox="0 0 100 100"><path d="M50 16c-15 0-22 12-22 26v14l-8 12h60l-8-12V42c0-14-7-26-22-26z" fill="#ecc66d"/><circle cx="50" cy="76" r="7" fill="#d9a84a"/></svg>`,
  village: `<svg viewBox="0 0 100 100"><path d="M18 70V48l16-14 16 14v22z" fill="#f6e3c8"/><path d="M12 50l22-20 22 20" fill="#e6c07a"/><path d="M52 70V52l14-12 14 12v18z" fill="#d5e1ee"/><path d="M47 54l19-17 19 17" fill="#f0d391"/></svg>`,
  loups: `<svg viewBox="0 0 100 100"><path d="M20 78l8-44 12 14h20l12-14 8 44-30 10z" fill="#9a3b6a"/><circle cx="40" cy="58" r="4" fill="#ffd37a"/><circle cx="60" cy="58" r="4" fill="#ffd37a"/></svg>`,
};

function phaseFront(kind, title, sub) {
  return `<div class="phasecard ${kind}"><div class="pc-title">${title}</div>${PHASE_ART[kind] || ''}<div class="pc-sub">${sub || ''}</div></div>`;
}

function caption(text, sub) {
  const c = document.createElement('div');
  c.className = 'cardcaption';
  c.innerHTML = `<div class="cc-title">${text}</div>${sub ? `<div class="cc-sub">${sub}</div>` : ''}`;
  return c;
}

// Fait apparaître une carte de dos, la retourne, la garde un moment, puis la fait partir.
async function showFlip({ front, cls = '', title, sub, hold = 2200, from = 'bottom', keep = false, button, g0 = gen }) {
  const st = stage();
  st.classList.add('show');
  const wrap = document.createElement('div');
  wrap.className = 'cardwrap';
  const card = makeCard(front, cls);
  wrap.appendChild(card);
  if (title) wrap.appendChild(caption(title, sub));
  st.appendChild(wrap);
  const start = from === 'top' ? 'translateY(-90vh) rotateZ(-18deg)' : 'translateY(90vh) rotateZ(14deg)';
  sfx.slide();
  await card.animate([{ transform: `${start} rotateY(0deg)` }, { transform: 'translateY(0) rotateZ(-3deg) rotateY(0deg)' }],
    { duration: 650, easing: 'cubic-bezier(.2,.9,.3,1.15)', fill: 'forwards' }).finished;
  await wait(250);
  sfx.flip();
  await card.animate([{ transform: 'rotateZ(-3deg) rotateY(0deg) scale(1)' }, { transform: 'rotateZ(1deg) rotateY(90deg) scale(1.12)' }, { transform: 'rotateZ(0deg) rotateY(180deg) scale(1)' }],
    { duration: 700, easing: 'ease-in-out', fill: 'forwards' }).finished;
  wrap.classList.add('revealed');
  if (g0 !== gen) hold = button ? 2500 : 0; // la phase a changé pendant l'animation : on écourte
  if (button) {
    const b = document.createElement('button');
    b.className = 'btn small'; b.textContent = button;
    wrap.appendChild(b);
    await holdFor(hold, new Promise((r) => b.addEventListener('click', r, { once: true })));
  } else await holdFor(hold);
  if (keep) return wrap;
  await card.animate([{ transform: 'rotateY(180deg) translateY(0) rotateZ(0)' }, { transform: 'rotateY(180deg) translateY(-100vh) rotateZ(20deg)' }],
    { duration: 500, easing: 'ease-in', fill: 'forwards' }).finished;
  wrap.remove();
  if (!st.children.length) st.classList.remove('show');
}

export const Cards = {
  // Pioche de la carte rôle en début de partie.
  drawRole(key, name, power) {
    return enqueue(async () => {
      const st = stage();
      st.classList.add('show');
      const deck = document.createElement('div');
      deck.className = 'deck';
      for (let i = 0; i < 6; i++) {
        const b = document.createElement('div');
        b.className = 'deckcard';
        b.style.transform = `translate(${(i - 3) * 3}px, ${-i * 3}px) rotate(${(i - 3) * 2}deg)`;
        b.innerHTML = `<img src="${cardUrl('dos')}" alt="">`;
        deck.appendChild(b);
      }
      st.appendChild(deck);
      const g = gen;
      for (let i = 0; i < 4 && g === gen; i++) { // mélange
        sfx.shuffle();
        const c = deck.children[i % deck.children.length];
        await c.animate([{ transform: c.style.transform }, { transform: `translate(${i % 2 ? 90 : -90}px, -20px) rotate(${i % 2 ? 12 : -12}deg)` }, { transform: c.style.transform }], { duration: 220, easing: 'ease-in-out' }).finished;
      }
      deck.remove();
      await showFlip({ front: roleFront(key), title: name, sub: power, hold: 9000, button: 'Compris', from: 'top', g0: g });
    });
  },

  phase(kind, title, sub, hold = 1400) {
    return enqueue(() => showFlip({ front: phaseFront(kind, title, sub), hold }));
  },

  // Carte d'un joueur révélée (mort, voyante, vote).
  reveal(key, title, sub, hold = 2600) {
    return enqueue(() => showFlip({ front: roleFront(key), title, sub, hold }));
  },

  // Abandonne les cartes en attente et écourte celle affichée (changement de phase).
  flush() {
    gen++;
    if (skipNow) skipNow();
  },

  clear() {
    gen++;
    if (skipNow) skipNow();
    queue = Promise.resolve();
    const st = stage();
    st.innerHTML = '';
    st.classList.remove('show');
  },

  // Fin de partie : toutes les cartes se retournent l'une après l'autre.
  async revealAll(container, list) {
    container.innerHTML = '';
    const els = list.map((p) => {
      const w = document.createElement('div');
      w.className = 'endcard' + (p.alive ? '' : ' dead');
      const c = makeCard(roleFront(p.role), 'mini');
      w.appendChild(c);
      const n = document.createElement('div');
      n.className = 'endname'; n.textContent = p.name; n.style.background = p.color;
      w.appendChild(n);
      container.appendChild(w);
      return c;
    });
    for (const c of els) {
      await wait(260);
      sfx.flip();
      c.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { duration: 600, easing: 'ease-in-out', fill: 'forwards' });
    }
  },
};
