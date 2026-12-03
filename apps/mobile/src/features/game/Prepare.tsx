import { pitchDeg, PostureDetector, type RoomPublic } from '@fronto/shared';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { haptic } from '../../haptics';
import { act } from '../../net/client';
import { useMotion } from '../../sensors/useMotion';
import { useApp } from '../../store/app';
import { Avatar, Button, Pulse, Screen, Txt } from '../../ui/kit';
import { colors, space } from '../../ui/theme';
import { playerMap, useMe } from '../hooks';
import { capturedNeutral } from './tilt';

/** Totem : « Pose le téléphone sur ton front » → détection de posture → turn:ready automatique. */
export function TotemPrepare({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const r = g.currentRound!;
  const p = playerMap(room).get(r.guesserId)!;
  const cat = room.categories.find((c) => c.id === r.category);
  const buttonsOnly = useApp((s) => s.prefs.buttonsOnly);
  const posture = useRef(new PostureDetector());
  const pitches = useRef<number[]>([]);
  const sent = useRef(false);
  const [stable, setStable] = useState(false);

  const ready = () => {
    if (sent.current) return;
    sent.current = true;
    haptic('go');
    void act('turn:ready', { roundId: r.id }).then((res) => {
      if (!res.ok) sent.current = false;
    });
  };

  useMotion(!buttonsOnly, (s) => {
    if (sent.current) return;
    const ok = posture.current.update(s);
    pitches.current.push(pitchDeg(s.x, s.y, s.z));
    if (pitches.current.length > 60) pitches.current.shift();
    if (ok) {
      const sorted = [...pitches.current].sort((a, b) => a - b);
      capturedNeutral.set(r.id, sorted[Math.floor(sorted.length / 2)] ?? 0);
      setStable(true);
      ready();
    }
  });

  return (
    <Screen>
      <Animated.View entering={FadeIn} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <Avatar emoji={p.avatar} color={p.color} size={90} />
        <Txt weight="bold" size={30} center>
          {p.nickname}, pose le téléphone sur ton front
        </Txt>
        <Pulse>
          <Txt size={90}>🤳</Txt>
        </Pulse>
        <Txt color={colors.textDim} center size={17}>
          Écran vers les autres, à l’horizontale.{'\n'}La manche démarre toute seule.
        </Txt>
        <View style={{ backgroundColor: colors.card, borderRadius: 999, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Txt weight="semibold">
            Catégorie : {cat?.emoji} {cat?.label}
          </Txt>
        </View>
        <Button big title={stable ? 'C’est parti !' : 'Je suis prêt'} onPress={ready} style={{ alignSelf: 'stretch' }} />
      </Animated.View>
    </Screen>
  );
}

/** Compagnons : « B se prépare » ; chez B (s'il vient de confirmer) : possibilité d'annuler. */
export function CompanionPrepare({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const { meId } = useMe(room);
  const guesserId = g.currentRound?.guesserId ?? g.holderPlayerId;
  const p = playerMap(room).get(guesserId)!;
  const mine = guesserId === meId;
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <Avatar emoji={p.avatar} color={p.color} size={100} />
        <Txt weight="bold" size={28} center>
          {mine ? 'À toi de deviner !' : `${p.nickname} se prépare…`}
        </Txt>
        <Txt color={colors.textDim} center>
          {mine ? 'Pose le téléphone de jeu sur ton front. Range le tien, écran caché !' : 'Prépare-toi à faire deviner.'}
        </Txt>
        {mine && g.handoff?.to === meId ? <Button variant="ghost" title="Ce n’est pas moi qui ai le téléphone" onPress={() => void act('handoff:reject', {})} /> : null}
      </View>
    </Screen>
  );
}
