# Stratégie de tests

| Niveau | Outil | Couverture |
|---|---|---|
| Unitaire | vitest (`packages/shared/test`) | rotation et reconstruction du cercle, score, codes, horloge, `TiltDetector` (seuils, hystérésis, cooldown, immunité, secousses), calibration |
| Intégration | vitest + vrais clients Socket.IO (`server/test/integration.test.ts`) | 30 scénarios : parties à 4, 2 et 12 joueurs, sens horaire/anti-horaire, passation, idempotence, réponses tardives, actions réservées au Totem, flush hors ligne, départ du destinataire, sauter/forcer, migration d'hôte, transfert du Totem, reprise, messages malformés, rate-limit, exclusion, contestation, mot caché au devineur |
| E2E serveur réel | `npm run e2e -w server -- --url https://fronto-server.onrender.com --players 4` | partie complète de bout en bout contre le serveur déployé (lobby → podium), avec passations confirmées depuis le téléphone du destinataire |
| Charge / manuel | `npm run bots` | des bots rejoignent un vrai salon et jouent (utile avec 1 seul téléphone) |
| Typage | `tsc --noEmit` (3 paquets, mode strict) | |
| E2E Android | Maestro (`apps/mobile/.maestro/smoke.yaml`) sur émulateur en CI | lancement, tutoriel, création de salon |
| Terrain | [PLAYTEST_CHECKLIST.md](PLAYTEST_CHECKLIST.md) | capteurs, vibrations et passation physique sur vrais téléphones |

Les capteurs, les vibrations et la passation physique ne sont pas testables de façon fiable sur émulateur :
ils doivent être validés sur appareil avec la checklist de playtest.
