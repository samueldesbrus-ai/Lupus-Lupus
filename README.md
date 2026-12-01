# Mala Luna

*Mala luna* : « mauvaise lune » en latin. (Ancien nom de travail : Lupus Lupus.)

Loup-garou en 3D dans le navigateur, façon jeu de société en papier découpé.
Le jour, on se promène dans le village ; la nuit, chacun porte sa lanterne et les loups chassent.
Réunions et votes autour du puits, cartes qui se retournent à chaque moment clé.

## Jouer

1. Un joueur clique sur **Créer une partie** et envoie le code (ou le lien) aux autres.
2. Les autres entrent le code et cliquent sur **Rejoindre**.
3. L'hôte choisit les cartes et les durées, puis lance la partie (3 joueurs minimum, idéal 6 à 12).

On parle de vive voix ou sur Discord : le jeu gère les phases, les éliminations et les votes.

| Touche | Action |
| --- | --- |
| Z Q S D / flèches | Se déplacer |
| E | Entrer chez soi / sortir, dévorer (loup, la nuit), sonner la cloche (le jour, près du puits) |
| R | Signaler un corps |
| L | Allumer / éteindre sa lanterne (la nuit) |
| V | Sonder un joueur (voyante, une fois par nuit) |

## Rôles de cette version

Loup-garou, simple villageois, voyante, capitaine (vote double), petite fille (lanterne qui porte plus loin),
chasseur (dernière flèche en mourant). Sorcière, Cupidon et voleur arrivent bientôt.

## Tester seul

Bouton **Tester seul avec des bots** sur l'accueil : les autres joueurs sont des bots qui se promènent, rentrent chez eux, chassent (s'ils sont loups), signalent les corps et votent. On peut choisir sa carte, afficher les rôles des bots et passer à la phase suivante.

Pour tester le vrai multijoueur sans internet :

Ouvrir `index.html?local=1` dans plusieurs onglets du même navigateur : les onglets se parlent
directement, sans internet. Il faut un petit serveur local, par exemple :

```
python3 -m http.server 8000
```

puis `http://localhost:8000/?local=1`.

## Technique

- Three.js (rendu 3D), PeerJS (multijoueur pair à pair, l'hôte arbitre la partie), aucune étape de build.
- `js/host.js` : règles et arbitrage (tourne chez l'hôte) · `js/main.js` : écrans, commandes, caméra ·
  `js/village.js` : décor · `js/character.js` : personnages animés (planches de sprites 8 directions, `assets/sprites/`) · `js/cards.js` : animations de cartes ·
  `js/layout.js` : disposition du village · `js/roles.js` : rôles.
- Mise en ligne : site statique (Netlify, dossier racine, pas de commande de build).
