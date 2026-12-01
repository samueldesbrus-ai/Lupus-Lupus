// Définition des rôles. "ready" = pouvoir déjà codé dans cette version.
export const ROLES = {
  'loup-garou': {
    name: 'Loup-Garou', camp: 'loups', ready: true,
    power: "La nuit, approche-toi d'un villageois seul et dévore-le (touche E). La meute n'a droit qu'à une victime par nuit (deux à partir de 3 loups). Le jour, fais semblant d'aider le village.",
  },
  'villageois': {
    name: 'Simple villageois', camp: 'village', ready: true,
    power: 'Aucun pouvoir, mais ta voix compte : démasque les loups et vote contre eux.',
  },
  'voyante': {
    name: 'Voyante', camp: 'village', ready: true,
    power: "Une fois par nuit, approche-toi d'un joueur et découvre sa carte (touche V). Il faut sortir et s'en approcher…",
  },
  'capitaine': {
    name: 'Capitaine', camp: 'village', ready: true, election: true,
    power: "Pas une carte : un titre. Au premier conseil, le village élit son capitaine, dont le vote comptera double. S'il meurt, on en élit un autre.",
  },
  'petite-fille': {
    name: 'Petite fille', camp: 'village', ready: true,
    power: "La nuit, ta lanterne éclaire plus loin, et tu peux épier par la fenêtre d'une maison pour voir qui s'y cache (touche V). Attention : on peut sentir ton regard…",
  },
  'chasseur': {
    name: 'Chasseur', camp: 'village', ready: true,
    power: "Si tu meurs, tu tires une dernière flèche sur le joueur de ton choix.",
  },
  'sorciere': {
    name: 'Sorcière', camp: 'village', ready: true,
    power: "Une potion de vie : quand les loups frappent, tu es prévenue ; rejoins le corps avant l'aube pour le ranimer. Une potion de mort : empoisonne un joueur près de toi. Chacune une seule fois (touche V).",
  },
  'cupidon': {
    name: 'Cupidon', camp: 'village', ready: false,
    power: 'Désigne deux amoureux liés à la vie à la mort. (Bientôt)',
  },
  'voleur': {
    name: 'Voleur', camp: 'village', ready: false,
    power: 'Échange sa carte avec celle d\'un autre joueur. (Bientôt)',
  },
};

// Rôles spéciaux qu'on peut cocher dans le salon, dans l'ordre d'ajout.
export const SPECIALS = ['voyante', 'capitaine', 'petite-fille', 'chasseur', 'sorciere', 'cupidon', 'voleur'];

export function wolvesFor(n) {
  if (n <= 7) return 1;
  if (n <= 10) return 2;
  return 3;
}

// Tire les rôles pour n joueurs selon les rôles spéciaux cochés.
export function dealRoles(n, enabled) {
  const deck = [];
  const w = wolvesFor(n);
  for (let i = 0; i < w; i++) deck.push('loup-garou');
  for (const r of SPECIALS) {
    if (deck.length >= n) break;
    if (enabled[r] && ROLES[r].ready && !ROLES[r].election) deck.push(r);
  }
  while (deck.length < n) deck.push('villageois');
  // mélange
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Dossier des fichiers du jeu (vide en local ; adresse du dépôt quand la page est publiée ailleurs).
const BASE = (typeof document !== 'undefined' && document.documentElement.dataset.base) || '';
export const cardUrl = (key) => `${BASE}assets/cards/${key}.webp`;
