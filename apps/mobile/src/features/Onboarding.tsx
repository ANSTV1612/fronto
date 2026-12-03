import React, { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { useApp } from '../store/app';
import { Button, Row, Screen, Txt } from '../ui/kit';
import { colors, space } from '../ui/theme';

const CARDS = [
  { emoji: '🤳', title: 'Un téléphone sur le front', text: "Le téléphone de jeu se pose sur ton front, écran vers les autres. Tu ne vois pas le mot… eux, si !" },
  { emoji: '↕️', title: 'Incline pour répondre', text: 'Penche le téléphone vers le BAS quand tu as trouvé, vers le HAUT pour passer. Des boutons existent aussi.' },
  { emoji: '🔄', title: 'Passe-le à ton voisin', text: "À la fin de ta manche, le téléphone te dit à qui le passer. Chacun garde aussi son propre téléphone pour suivre la partie." },
];

export function Onboarding() {
  const [i, setI] = useState(0);
  const done = () => useApp.getState().setPrefs({ onboardingDone: true });
  const c = CARDS[i]!;
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Animated.View key={i} entering={FadeInRight} exiting={FadeOutLeft} style={{ alignItems: 'center', gap: space.lg }}>
          <Txt size={110}>{c.emoji}</Txt>
          <Txt weight="bold" size={30} center>
            {c.title}
          </Txt>
          <Txt size={18} color={colors.textDim} center style={{ paddingHorizontal: space.lg }}>
            {c.text}
          </Txt>
        </Animated.View>
      </View>
      <Row style={{ justifyContent: 'center', marginBottom: space.lg }}>
        {CARDS.map((_, k) => (
          <View key={k} style={{ width: k === i ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: k === i ? colors.primary : colors.border }} />
        ))}
      </Row>
      <View style={{ gap: space.sm, marginBottom: space.xl }}>
        <Button big title={i < CARDS.length - 1 ? 'Suivant' : "C'est parti !"} onPress={() => (i < CARDS.length - 1 ? setI(i + 1) : done())} />
        <Button variant="ghost" title="Passer" onPress={done} />
      </View>
    </Screen>
  );
}
