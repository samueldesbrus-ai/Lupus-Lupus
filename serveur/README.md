# Branche `vocal-proximite` : vocal de proximité et serveur de parties

Cette branche n'est **pas** en ligne pour les joueurs : le jeu public (GitHub Pages, branche `main`) n'est pas modifié.

## 1. Le vocal de proximité (`js/voix.js`)

- Bouton **🎙️ Activer le vocal** en bas à droite, dans le salon et en partie. Une fois activé, toucher le bouton coupe ou rouvre le micro.
- Chaque joueur est relié **en direct** aux autres (WebRTC, pair à pair). Le son ne passe ni par l'hôte ni par le serveur : le téléphone de l'hôte ne porte pas le son des autres.
- **C'est l'émetteur qui règle le volume de sa voix pour chaque auditeur.** Quand le volume tombe à zéro, il n'envoie plus rien : pas de triche possible en bricolant son navigateur, et moins de batterie et de données.
- Des ondes s'affichent à côté du nom de ceux qui parlent.

### Règles (fonction `hearing()`, testées)

| Situation | Qui entend |
|---|---|
| Salon, fin de partie | Tout le monde |
| Jour | Voix pleine jusqu'à 230 px, puis elle baisse, et plus rien au-delà de 560 px |
| Nuit | On chuchote : pleine voix jusqu'à 120 px, plus rien au-delà de 300 px |
| Nuit, loups | La meute s'entend **partout**. Un villageois tout proche d'un loup peut aussi le surprendre |
| Dans une maison | Seulement les colocataires, rien entre dedans et dehors |
| Conseil (halle) | Tout le monde, vivants |
| Fantômes | Ils se parlent entre eux partout. Ils entendent les vivants proches, mais les vivants ne les entendent pas |

Les portées se règlent dans `PORTEE` (en haut de la fonction).

## 2. Le serveur de parties (dossier `serveur/`)

**Pourquoi :** aujourd'hui, le téléphone de l'hôte fait tourner la partie. S'il ferme l'appli, la partie s'arrête. Avec le serveur, la partie tourne chez Cloudflare. Le créateur de la salle garde seulement les droits de lancer la partie et de la régler, et s'il part, la main passe au joueur suivant.

**Comment :** un Cloudflare Worker avec des **Durable Objects**, un objet par salle, nommé par son code à 4 lettres. L'objet exécute **exactement la même logique de partie** (`js/host.js`) que le téléphone de l'hôte. `tools/serveur-build.py` la copie dans `serveur/src/jeu` au moment du déploiement. Les joueurs s'y connectent en WebSocket. La reconnexion automatique fonctionne comme sur la branche principale.

**Gratuit :**
- Durable Objects sur l'offre gratuite : 100 000 requêtes par jour et 13 000 Go-s de calcul par jour.
- Les messages envoyés par le serveur ne comptent pas. Les messages reçus comptent pour 1/20e de requête.
- Pour limiter le trafic, les joueurs n'envoient leur position que s'ils bougent, ou une fois par seconde.
- Vocal : le relais TURN de Cloudflare Realtime (1 000 Go gratuits par mois) sert quand le direct est impossible, par exemple en 4G. Sans clé TURN, le vocal marche quand même pour la plupart des connexions.

### Mise en ligne (une seule fois)

1. Créer un compte gratuit sur https://dash.cloudflare.com.
2. Sur ton Mac, dans le dossier du projet :
   ```
   cd serveur
   npm install
   npx wrangler login      # ouvre le navigateur pour autoriser
   npm run deploy          # affiche l'adresse, ex. mala-luna.<ton-compte>.workers.dev
   ```
3. Mettre cette adresse dans `js/config.js` (`SERVEUR = 'mala-luna.<ton-compte>.workers.dev'`).
4. Facultatif, pour le vocal en 4G : dans le tableau de bord Cloudflare, Realtime, TURN, créer une clé, puis :
   ```
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```

### Tester en local

```
cd serveur && npm install && npm run dev      # serveur sur 127.0.0.1:8787
python3 -m http.server 8123                   # depuis la racine du projet
# ouvrir http://localhost:8123/index.html?serveur=127.0.0.1:8787 dans plusieurs fenêtres
```

## 3. Ce qui a été vérifié (trois navigateurs séparés, micro simulé)

- **Serveur local** : créer et rejoindre une salle, seul le créateur peut lancer la partie, lancement, reconnexion d'un joueur avec le même rôle.
- **Vocal, dans les deux modes** (serveur, et téléphone de l'hôte) :
  - chacun est relié aux autres ;
  - Bruno, à 80 px d'Alice, l'entend ;
  - Chloé, à 1 200 px, ne reçoit rien, puisque Alice ne lui envoie plus rien.
- **Les 17 règles d'écoute**, testées une par une.

**Pas encore vérifié** : de vrais téléphones (micro sur iPhone, écho sans écouteurs, 4G), et le déploiement réel chez Cloudflare.
