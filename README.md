# FRONTO — le jeu du « Devine-Tête » où le téléphone fait le tour de la table

Chaque joueur a l'app sur son propre téléphone et rejoint un salon par code ou par QR.
Un seul téléphone, le **Totem**, passe physiquement de main en main autour du cercle.
Le joueur qui le tient le pose sur son front, les autres le font deviner, et il incline
le téléphone **vers le bas** pour une bonne réponse ou **vers le haut** pour passer.
Les autres téléphones servent de **compagnons** : ils affichent le mot, le score et le
prochain joueur, et confirment la réception du Totem.

| Dossier | Contenu |
|---|---|
| `packages/shared` | Types, protocole (zod), rotation du cercle, score, détection d'inclinaison (logique pure, testée) |
| `server` | Serveur Node 22 / Socket.IO autoritaire, banque de 800 mots FR, bots de test |
| `apps/mobile` | App Expo SDK 58 / React Native (Android, iOS possible) |
| `docs/` | Architecture, protocole, déploiement, tests, décisions, checklist de playtest |

## Démarrage rapide (dev)

```bash
npm ci
```

```bash
npm run dev:server
```

```bash
npm run dev:mobile
```

Pour l'émulateur Android, le serveur est joignable à `http://10.0.2.2:3001`. Sur un vrai téléphone, ouvrez
**Réglages ⚙️ → Serveur** et saisissez `http://<IP-de-votre-PC>:3001`.

Pour simuler des joueurs avec des bots :

```bash
npm run bots -- --url http://localhost:3001 --code ABCDE --count 3
```

## Tests

```bash
npm test
```

Cette commande lance 42 tests unitaires (shared) et 30 scénarios d'intégration multi-clients (server).

```bash
npm run typecheck
```

## APK

Voir [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). En résumé :

```bash
EXPO_PUBLIC_SERVER_URL=https://fronto-server.onrender.com bash apps/mobile/scripts/build-apk.sh
```

Le workflow GitHub Actions `Android APK` construit l'APK, le teste sur émulateur avec Maestro
et le publie dans une Release à chaque tag `v*`.
