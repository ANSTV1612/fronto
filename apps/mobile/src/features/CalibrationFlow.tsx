import { computeCalibration, pitchDeg, PostureDetector, TiltDetector, type MotionSample, type TiltProfile } from '@fronto/shared';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Flash } from '../animations';
import { play } from '../audio';
import { haptic } from '../haptics';
import { useMotion, useMotionAvailable } from '../sensors/useMotion';
import { useApp } from '../store/app';
import { Button, Txt } from '../ui/kit';
import { colors, space } from '../ui/theme';

type Step = 'intro' | 'place' | 'down' | 'up' | 'result' | 'test' | 'done' | 'failed' | 'nosensor';

const TEST_WORDS = ['GIRAFE', 'PIZZA'];

/**
 * Calibration guidée par sons et vibrations (le joueur ne voit pas l'écran quand le téléphone est sur son front ;
 * les autres joueurs peuvent lire les grosses consignes).
 */
export function CalibrationFlow({ onFinish }: { onFinish: (profile: TiltProfile | null) => void }) {
  const available = useMotionAvailable();
  const [step, setStep] = useState<Step>('intro');
  const [msg, setMsg] = useState('');
  const [flash, setFlash] = useState<{ n: number; c: string; l: string }>({ n: 0, c: colors.correct, l: '' });
  const [testIdx, setTestIdx] = useState(0);
  const posture = useRef(new PostureDetector(30, 1200));
  const neutral = useRef<number[]>([]);
  const peak = useRef({ min: 0, max: 0 });
  const stepStart = useRef(0);
  const downPeak = useRef(0);
  const profile = useRef<TiltProfile | null>(null);
  const detector = useRef<TiltDetector | null>(null);

  useEffect(() => {
    if (available === false) setStep('nosensor');
  }, [available]);

  const enabled = ['place', 'down', 'up', 'test'].includes(step);

  useMotion(enabled, (s: MotionSample) => {
    const p = pitchDeg(s.x, s.y, s.z);
    if (step === 'place') {
      if (posture.current.update(s)) {
        neutral.current.push(p);
        if (neutral.current.length > 40) {
          haptic('correct');
          play('correct');
          peak.current = { min: p, max: p };
          stepStart.current = s.t;
          setStep('down');
        }
      } else neutral.current = [];
    } else if (step === 'down' || step === 'up') {
      peak.current.min = Math.min(peak.current.min, p);
      peak.current.max = Math.max(peak.current.max, p);
      if (s.t - stepStart.current > 2600) {
        if (step === 'down') {
          downPeak.current = extreme();
          haptic('pass');
          play('pass');
          const n = median(neutral.current);
          peak.current = { min: n, max: n };
          stepStart.current = s.t;
          setStep('up');
        } else {
          haptic('roundEnd');
          play('end');
          finishMeasure();
        }
      }
    } else if (step === 'test' && detector.current) {
      const ev = detector.current.update(s);
      if (ev) {
        haptic(ev === 'CORRECT' ? 'correct' : 'pass');
        play(ev === 'CORRECT' ? 'correct' : 'pass');
        setFlash((f) => ({ n: f.n + 1, c: ev === 'CORRECT' ? colors.correct : colors.pass, l: ev === 'CORRECT' ? '✔' : 'PASSE' }));
        if (testIdx + 1 >= TEST_WORDS.length) setTimeout(() => setStep('done'), 700);
        else {
          setTestIdx((i) => i + 1);
          detector.current.reset(Date.now());
        }
      }
    }
  });

  function median(xs: number[]) {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)] ?? 0;
  }
  function extreme() {
    const n = median(neutral.current);
    return Math.abs(peak.current.max - n) > Math.abs(peak.current.min - n) ? peak.current.max : peak.current.min;
  }
  function finishMeasure() {
    const r = computeCalibration(neutral.current, downPeak.current, extreme());
    if (!r.ok) {
      setMsg(r.reason ?? 'Mouvement non reconnu.');
      setStep('failed');
      return;
    }
    profile.current = {
      neutralDeg: r.calibration.neutralDeg,
      downSign: r.calibration.downSign,
      downThresholdDeg: r.config.downThresholdDeg ?? 45,
      upThresholdDeg: r.config.upThresholdDeg ?? 45,
    };
    useApp.setState({ deviceDownSign: r.calibration.downSign, myTiltProfile: profile.current });
    detector.current = new TiltDetector({ ...useApp.getState().prefs.tilt, downThresholdDeg: profile.current.downThresholdDeg, upThresholdDeg: profile.current.upThresholdDeg }, r.calibration);
    detector.current.reset(Date.now());
    setTestIdx(0);
    setStep('result');
  }

  const restart = () => {
    posture.current.reset();
    neutral.current = [];
    setStep('place');
  };

  const big = (t: string, color = '#fff') => (
    <Animated.View key={t} entering={ZoomIn.springify()}>
      <Txt weight="bold" size={46} center color={color}>
        {t}
      </Txt>
    </Animated.View>
  );

  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: space.lg }}>
      {step === 'intro' && (
        <Animated.View entering={FadeIn} style={{ gap: space.lg }}>
          <Txt size={80} center>
            🎯
          </Txt>
          <Txt weight="bold" size={28} center>
            Calibrage des mouvements
          </Txt>
          <Txt color={colors.textDim} center size={17}>
            1. Pose le téléphone sur ton front, écran vers l’extérieur, à l’horizontale.{'\n'}2. Au 1er bip, incline vers le BAS (bonne réponse).{'\n'}3. Au 2e bip, incline vers le HAUT (passer).{'\n'}Une longue vibration annonce la fin.
          </Txt>
          <Button big title="Commencer" onPress={restart} />
          <Button variant="ghost" title="Passer (utiliser les boutons)" onPress={() => onFinish(null)} />
        </Animated.View>
      )}
      {step === 'place' && (
        <View style={{ gap: space.lg }}>
          {big('📱 SUR LE FRONT')}
          <Txt color={colors.textDim} center>
            Garde-le immobile, à l’horizontale…
          </Txt>
        </View>
      )}
      {step === 'down' && big('⬇️ VERS LE BAS', colors.correct)}
      {step === 'up' && big('⬆️ VERS LE HAUT', colors.pass)}
      {step === 'result' && (
        <Animated.View entering={FadeIn} style={{ gap: space.lg }}>
          <Txt size={64} center>
            ✅
          </Txt>
          <Txt weight="bold" size={24} center>
            Mesures enregistrées
          </Txt>
          <Txt color={colors.textDim} center>
            Seuils : bas {profile.current?.downThresholdDeg}° · haut {profile.current?.upThresholdDeg}°{'\n'}Petit test : remets le téléphone sur ton front et fais deviner 2 mots.
          </Txt>
          <Button big title="Faire le test" onPress={() => setStep('test')} />
          <Button variant="ghost" title="Terminer sans tester" onPress={() => onFinish(profile.current)} />
        </Animated.View>
      )}
      {step === 'test' && (
        <View style={{ gap: space.md }}>
          {big(TEST_WORDS[testIdx]!)}
          <Txt color={colors.textDim} center>
            Bas = trouvé · Haut = passer
          </Txt>
        </View>
      )}
      {step === 'done' && (
        <Animated.View entering={FadeIn} style={{ gap: space.lg }}>
          <Txt size={80} center>
            🎉
          </Txt>
          <Txt weight="bold" size={26} center>
            Parfait, tu es prêt !
          </Txt>
          <Button big title="Continuer" onPress={() => onFinish(profile.current)} />
        </Animated.View>
      )}
      {step === 'failed' && (
        <Animated.View entering={FadeIn} style={{ gap: space.lg }}>
          <Txt size={64} center>
            🤔
          </Txt>
          <Txt weight="bold" size={22} center>
            {msg}
          </Txt>
          <Txt color={colors.textDim} center>
            Fais des mouvements plus francs (comme un grand « oui » de la tête).
          </Txt>
          <Button big title="Réessayer" onPress={restart} />
          <Button variant="ghost" title="Utiliser les boutons" onPress={() => onFinish(null)} />
        </Animated.View>
      )}
      {step === 'nosensor' && (
        <View style={{ gap: space.lg }}>
          <Txt weight="bold" size={22} center>
            Capteurs de mouvement indisponibles
          </Txt>
          <Txt color={colors.textDim} center>
            Ce téléphone jouera avec les boutons tactiles.
          </Txt>
          <Button
            big
            title="Continuer"
            onPress={() => {
              useApp.getState().setPrefs({ buttonsOnly: true });
              onFinish(null);
            }}
          />
        </View>
      )}
      <Flash trigger={flash.n} color={flash.c} label={flash.l} />
    </View>
  );
}
