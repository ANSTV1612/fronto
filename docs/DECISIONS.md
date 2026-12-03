# Décisions d'architecture (ADR)

1. **Expo + React Native plutôt que natif/Flutter/PWA.** Un seul code TypeScript partagé avec le serveur,
   l'accès aux capteurs et aux vibrations, et la production d'un vrai APK. Une PWA a été écartée à cause de l'accès capteurs sur iOS et du maintien de l'écran allumé.
2. **Serveur Socket.IO autoritaire plutôt que Firebase/Supabase.** Une machine à états avec des minuteurs serveur
   rend la triche et les divergences impossibles. La reconnexion et le repli en polling sont fournis par Socket.IO.
3. **État en mémoire.** Les parties sont courtes et éphémères. Redis n'est utile que pour passer à plusieurs instances,
   ce qui n'est pas nécessaire au départ.
4. **Instantanés complets plutôt que deltas.** L'état est petit (< 10 ko). Les instantanés sont plus simples et se rattrapent tout seuls après une perte de messages.
5. **Totem unique qui circule** plutôt qu'un « chacun son téléphone ». C'est le cœur ludique demandé, et cela garantit l'équité : même écran, mêmes capteurs.
6. **Angle de pitch `asin(gz/|g|)`.** Il est indépendant du sens du paysage, et le signe est calibré par appareil
   (la convention diffère entre Android et iOS).
7. **Reanimated plutôt que Skia pour les particules.** Cela évite une dépendance native lourde, et les performances suffisent pour moins de 40 particules.
8. **PanResponder plutôt que Gesture Handler** pour le placement en cercle. L'API v3 de RNGH n'était pas stabilisée pour SDK 58,
   et PanResponder suffit pour un glisser-déposer simple.
9. **Pas de compte utilisateur.** Le joueur choisit un pseudo et un avatar, et dispose d'un `deviceId` local, ce qui donne zéro friction en soirée.
10. **URL du serveur réglable dans l'app.** On peut faire un test local ou changer d'hébergeur sans recompiler l'APK.
