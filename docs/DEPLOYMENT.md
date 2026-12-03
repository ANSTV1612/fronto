# Déploiement

## 1. Serveur (Render, gratuit)

Le dépôt contient `render.yaml` (Docker, Frankfurt, health check `/health`).

1. Sur https://dashboard.render.com, choisissez **New → Blueprint**, sélectionnez le dépôt GitHub, puis **Apply**.
2. Vérifiez le service :

```bash
curl https://fronto-server.onrender.com/health
```

Sur l'offre gratuite, le service s'endort après 15 min d'inactivité. Le premier joueur attend alors environ 30 à 50 s,
et l'app affiche « Réveil du serveur… » pendant ce temps.

Variables d'environnement :

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | port d'écoute | 3001 (8080 dans Docker) |
| `CORS_ORIGINS` | origines autorisées | `*` |
| `ROOM_TTL_MIN` | durée de vie d'un salon inactif (min) | 30 |
| `LOG_LEVEL` | niveau des logs pino | info |

Le serveur peut aussi tourner ailleurs avec Docker :

```bash
docker build -f server/Dockerfile -t fronto-server . && docker run -p 8080:8080 fronto-server
```

## 2. APK Android

Prérequis : Node 22, JDK 17, Android SDK (platform 36, build-tools 36).

```bash
export EXPO_PUBLIC_SERVER_URL=https://fronto-server.onrender.com
```

```bash
bash apps/mobile/scripts/build-apk.sh
```

Signature release : définissez `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` et
`ANDROID_KEY_PASSWORD`. Le script `patch-signing.cjs` injecte alors la configuration dans Gradle. Sans ces
variables, l'APK est signé avec la clé de debug : il s'installe quand même, mais les mises à jour devront
garder la même clé.

**Ne commitez jamais le keystore.** En CI, il passe par les secrets GitHub `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` et `ANDROID_KEY_PASSWORD`. Définissez aussi la variable de dépôt `FRONTO_SERVER_URL`.

Chaque push sur `main` qui touche l'app construit l'APK, que l'on trouve dans les artefacts du workflow *Android APK*.
Pour publier une version : sur GitHub, allez dans **Releases → Draft a new release**, choisissez le tag `v1.0.0`, puis **Publish**.
Le workflow construit alors l'APK, le teste sur émulateur et l'attache automatiquement à la Release.

## 3. Installer l'APK

1. Ouvrez le lien de la Release sur le téléphone et téléchargez `fronto-*.apk`.
2. Autorisez « Installer des applis inconnues » pour le navigateur.
3. Installez l'app.

Si le serveur change, il n'est pas nécessaire de recompiler : passez par **Réglages ⚙️ → Serveur**.
