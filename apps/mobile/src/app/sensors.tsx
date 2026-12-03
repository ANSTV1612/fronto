import { DEFAULT_TILT_CONFIG, pitchDeg, TiltDetector, type TiltEvent } from '@fronto/shared';
import { router } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { haptic } from '../haptics';
import { useMotion, useMotionAvailable } from '../sensors/useMotion';
import { useApp } from '../store/app';
import { colors, space } from '../ui/theme';
import { Button, Card, Row, Screen, Txt } from '../ui/kit';

/** Écran de test : angle en direct, seuils, et déclenchements du détecteur réel. */
export default function Sensors() {
  const available = useMotionAvailable();
  const prefs = useApp((s) => s.prefs);
  const sign = useApp((s) => s.deviceDownSign) ?? -1;
  const neutral = useRef(0);
  const detector = useMemo(() => new TiltDetector(prefs.tilt, { neutralDeg: 0, downSign: sign }), [prefs.tilt, sign]);
  const [view, setView] = useState({ raw: 0, rel: 0, gyro: 0, g: [0, 0, 0] as number[] });
  const [events, setEvents] = useState<{ e: TiltEvent; at: number }[]>([]);
  const last = useRef(0);

  useMotion(true, (s) => {
    const ev = detector.update(s);
    if (ev) {
      haptic(ev === 'CORRECT' ? 'correct' : 'pass');
      setEvents((l) => [{ e: ev, at: Date.now() }, ...l].slice(0, 8));
    }
    if (s.t - last.current > 66) {
      last.current = s.t;
      setView({ raw: pitchDeg(s.x, s.y, s.z), rel: detector.relativeDeg, gyro: s.gyro ?? 0, g: [s.x, s.y, s.z] });
    }
  });

  const cfg = { ...DEFAULT_TILT_CONFIG, ...prefs.tilt };
  const pct = (deg: number) => `${50 + (Math.max(-90, Math.min(90, deg)) / 90) * 50}%` as const;

  return (
    <Screen>
      <Row style={{ alignItems: 'center', marginTop: space.md }}>
        <Pressable accessibilityLabel="Retour" onPress={() => router.back()} hitSlop={16}>
          <Txt size={28}>←</Txt>
        </Pressable>
        <Txt size={26} weight="bold">Test des capteurs</Txt>
      </Row>
      {available === false ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt>Capteur de mouvement indisponible sur cet appareil : utilise le mode boutons.</Txt>
        </Card>
      ) : (
        <View style={{ gap: space.lg, marginTop: space.lg }}>
          <Card>
            <Txt color={colors.textDim}>Pose le téléphone sur ton front puis incline vers le bas (✅) ou le haut (⏭️).</Txt>
            <Txt size={48} weight="bold" center style={{ marginTop: space.md }}>{view.rel.toFixed(0)}°</Txt>
            <View style={{ height: 28, borderRadius: 14, backgroundColor: colors.card, marginTop: space.md, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', left: pct(-cfg.upThresholdDeg), width: 2, top: 0, bottom: 0, backgroundColor: colors.warning }} />
              <View style={{ position: 'absolute', left: pct(cfg.downThresholdDeg), width: 2, top: 0, bottom: 0, backgroundColor: colors.success }} />
              <View style={{ position: 'absolute', left: pct(view.rel), marginLeft: -10, top: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary }} />
            </View>
            <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <Txt size={12} color={colors.textMute}>⏭️ haut −{cfg.upThresholdDeg}°</Txt>
              <Txt size={12} color={colors.textMute}>bas +{cfg.downThresholdDeg}° ✅</Txt>
            </Row>
            <Txt size={12} color={colors.textMute} style={{ marginTop: space.sm }}>
              brut {view.raw.toFixed(1)}° · neutre {neutral.current.toFixed(1)}° · gyro {view.gyro.toFixed(2)} rad/s · g=({view.g.map((v) => v.toFixed(1)).join(', ')})
            </Txt>
            <Button
              variant="secondary"
              title="Définir la position actuelle comme neutre"
              style={{ marginTop: space.md }}
              onPress={() => {
                neutral.current = view.raw;
                detector.setCalibration({ neutralDeg: view.raw, downSign: sign });
                detector.reset(Date.now(), false);
              }}
            />
          </Card>
          <Card>
            <Txt weight="bold">Déclenchements</Txt>
            {events.length === 0 ? <Txt color={colors.textMute}>Aucun pour l'instant.</Txt> : null}
            {events.map((e) => (
              <Txt key={e.at} color={e.e === 'CORRECT' ? colors.success : colors.warning}>
                {e.e === 'CORRECT' ? '✅ Bonne réponse' : '⏭️ Passer'} · {new Date(e.at).toLocaleTimeString()}
              </Txt>
            ))}
          </Card>
        </View>
      )}
    </Screen>
  );
}
