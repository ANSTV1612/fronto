# Architecture

## Vue d'ensemble

```
 Téléphones (Expo/RN)                 Serveur (Node 22 + Socket.IO)
 ┌───────────────┐   WebSocket         ┌──────────────────────────────┐
 │ Totem         │◀──────────────────▶│ net/server.ts                │
 │ (capteurs)    │  C2S validés zod    │  sessions, rate-limit,       │
 ├───────────────┤  S2C snapshots      │  idempotence (actionId)      │
 │ Compagnons ×N │◀──────────────────▶│ game/Room.ts (état autorité) │
 └───────────────┘                     │ words/ (800 mots, 10 catég.) │
        ▲   ▲                          └──────────────────────────────┘
        │   └ packages/shared : types, protocole, rotation, score, tilt
```

* **Serveur autoritaire.** Toute la logique de jeu (phases, minuteurs, score, rotation, passation) vit dans
  `Room`. Les clients envoient des *intentions*. Le serveur renvoie un instantané complet et versionné
  (`stateVersion`), personnalisé par destinataire : le devineur ne reçoit jamais le mot courant, et seul le Totem reçoit le paquet de mots.
* **Appareil ≠ joueur.** Un `Player` est lié à un `deviceId`. `settings.totemDeviceId` désigne le téléphone qui circule.
  Pour chaque manche, le serveur connaît le devineur, et le Totem utilise son **profil d'inclinaison** (calibré sur son propre téléphone).
* **Machine à états** : `LOBBY → SEATING → CALIBRATION → IN_GAME (TURN_PREPARE → COUNTDOWN → PLAYING → ROUND_SUMMARY → HANDOFF_PENDING → HANDOFF_CONFIRMED → …) → GAME_OVER`,
  plus `PAUSED`, atteint si le Totem est hors ligne ou sur demande de l'hôte.
* **Rotation** : `order[i+1]` est le voisin de gauche de `order[i]` dans le sens horaire ; le sens anti-horaire inverse l'ordre.
  `reconstructCircle` reconstruit le cercle à partir des déclarations « qui est à ma gauche » et détecte les conflits.
* **Robustesse réseau** :
  * reprise de session par `sessionToken` ;
  * délai de grâce de 60 s avant de passer à `LEFT` ;
  * migration de l'hôte ;
  * transfert du Totem ;
  * réponses hors ligne mises en tampon puis rejouées via `round:flush` ;
  * synchronisation d'horloge par médiane des offsets.

## Client mobile

* `expo-router` (`src/app`), `zustand` persistant (profil, préférences, session, réponses en attente).
* `src/net/client.ts` gère la connexion, les accusés de réception, la reprise de session, la synchro d'horloge et le vidage des réponses en attente.
* Capteurs : `DeviceMotion` à 60 Hz alimente `TiltDetector` (shared), qui fonctionne en trois états ARMED → PENDING → TRIGGERED, avec hystérésis, maintien, cooldown, immunité et rejet des secousses via le gyroscope.
* Animations : Reanimated 4 (particules, flèche de passation, flash, confettis). Retours sensoriels : expo-haptics, motifs `Vibration` et sons expo-audio.
