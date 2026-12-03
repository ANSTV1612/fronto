import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../store/app';
import { Txt } from './kit';
import { colors, radius, space } from './theme';

/** Bandeau réseau non bloquant (connexion / reconnexion / réveil du serveur). */
export function NetworkBanner() {
  const conn = useApp((s) => s.conn);
  const ever = useApp((s) => s.everConnected);
  const pending = useApp((s) => s.pendingAnswers.length);
  const insets = useSafeAreaInsets();
  const [since, setSince] = useState(Date.now());
  const [, tick] = useState(0);
  useEffect(() => setSince(Date.now()), [conn]);
  useEffect(() => {
    if (conn === 'connected') return;
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [conn]);
  if (conn === 'connected' && !pending) return null;
  const waited = Math.round((Date.now() - since) / 1000);
  const text =
    conn === 'connected'
      ? `Synchronisation de ${pending} réponse(s)…`
      : !ever
        ? waited > 4
          ? `Réveil du serveur… (${waited} s) — cela peut prendre jusqu'à une minute`
          : 'Connexion au serveur…'
        : 'Connexion perdue — reconnexion en cours…';
  return (
    <Animated.View entering={FadeInUp} exiting={FadeOutUp} pointerEvents="none" style={{ position: 'absolute', top: insets.top + 4, left: space.lg, right: space.lg, alignItems: 'center' }}>
      <View style={{ backgroundColor: conn === 'connected' ? colors.accent : colors.warning, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: 6 }}>
        <Txt size={13} weight="semibold" color="#14102A" center>
          {text}
        </Txt>
      </View>
    </Animated.View>
  );
}

/** Messages humains (erreurs, infos). */
export function NoticeToast() {
  const notice = useApp((s) => s.notice);
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!notice) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 4200);
    return () => clearTimeout(t);
  }, [notice]);
  if (!notice || !visible) return null;
  return (
    <Animated.View entering={FadeInUp} exiting={FadeOutUp} style={{ position: 'absolute', bottom: insets.bottom + 16, left: space.lg, right: space.lg }}>
      <Pressable onPress={() => setVisible(false)} accessibilityRole="alert" style={{ backgroundColor: notice.kind === 'error' ? colors.danger : colors.cardHi, borderRadius: radius.md, padding: space.lg }}>
        <Txt weight="medium" center>
          {notice.text}
        </Txt>
      </Pressable>
    </Animated.View>
  );
}
