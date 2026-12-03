# Protocole temps réel (Socket.IO)

Tous les messages client → serveur sont validés par les schémas zod `C2S` (`packages/shared/src/protocol.ts`).
Ils portent un `actionId` (UUID), que le serveur rend idempotent : il garde un cache des 200 derniers par joueur.
Chaque message reçoit un accusé `Ack<T> = { ok: true, data } | { ok: false, error: { code, message } }`.

## Client → serveur

| Événement | Qui | Effet |
|---|---|---|
| `time:ping` | tous | synchro d'horloge (renvoie l'heure serveur) |
| `room:create` / `room:join` | tous | crée ou rejoint un salon (code de 5 caractères) et renvoie `sessionToken` |
| `room:resume` | tous | reprend une session après coupure |
| `room:leave`, `room:kick` | tous / hôte | quitter / exclure un joueur |
| `settings:update` | hôte | catégories, durée, tours, sens, Totem… |
| `seating:set`, `seating:confirm` | tous / hôte | déclarer son voisin, valider le cercle |
| `calibration:done` | tous | profil d'inclinaison (ou `null` pour le mode boutons) |
| `game:start` | hôte | démarre la partie |
| `turn:ready` | Totem | le devineur est en posture : lance le compte à rebours |
| `round:answer` | Totem | `{ roundId, cursor, result: CORRECT\|PASS, clientTs }` |
| `round:flush` | Totem | rejoue les réponses faites hors ligne |
| `round:contest` | compagnon | conteste une réponse (pendant le résumé) |
| `summary:continue` | hôte/Totem | passe au transfert |
| `handoff:confirm` | Totem (appui long) ou compagnon du destinataire | confirme la réception du Totem |
| `handoff:reject`, `handoff:skip`, `handoff:force` | destinataire / hôte | refuser, sauter un joueur, forcer |
| `totem:transfer` | hôte | désigne un autre téléphone comme Totem |
| `game:pause` / `game:resume` / `game:abort` / `game:rematch` | hôte | contrôle de partie |

## Serveur → client

| Événement | Contenu |
|---|---|
| `room:snapshot` | `{ room: RoomPublic, serverTime }`, envoyé après chaque changement, regroupé par microtâche |
| `fx:haptic` | indice sensoriel ciblé (ton tour approche, Totem arrivé…) |
| `room:kicked` | le joueur a été exclu |
| `error` | erreur non liée à une action |

Les clients ignorent tout instantané dont `stateVersion` est inférieur à celui qu'ils ont déjà.

## Minuteurs serveur (valeurs par défaut)

| Minuteur | Valeur |
|---|---|
| compte à rebours | 3 s |
| résumé | 8 s |
| armement de la passation | 1,2 s |
| rappels de passation | toutes les 20 s |
| options hôte | 45 s |
| grâce de déconnexion | 60 s |
| tolérance de réponse en fin de manche | 250 ms |
