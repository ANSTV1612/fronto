import React, { useEffect, useMemo } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Txt } from '../ui/kit';

const { width: W } = Dimensions.get('window');

function seeded(i: number) {
  const x = Math.sin(i * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

function Particle({ clock, i, n, dir, mode, color, spread }: { clock: SharedValue<number>; i: number; n: number; dir: 1 | -1; mode: 'out' | 'in' | 'converge'; color: string; spread: number }) {
  const off = i / n;
  const jitterY = (seeded(i) - 0.5) * spread;
  const size = 6 + seeded(i + 7) * 12;
  const a = useAnimatedStyle(() => {
    const t = (clock.value + off) % 1;
    let x = 0;
    let y = jitterY;
    if (mode === 'out') x = dir * interpolate(t, [0, 1], [0, W * 0.75]);
    else if (mode === 'in') x = -dir * interpolate(t, [0, 1], [W * 0.75, 0]);
    else {
      const ang = off * Math.PI * 2;
      const rr = interpolate(t, [0, 1], [W * 0.6, 0]);
      x = Math.cos(ang) * rr;
      y = Math.sin(ang) * rr;
    }
    const wave = Math.sin((t + off) * Math.PI * 4) * 10;
    return {
      opacity: mode === 'converge' ? interpolate(t, [0, 0.8, 1], [0, 1, 0]) : interpolate(t, [0, 0.15, 0.8, 1], [0, 1, 0.9, 0]),
      transform: [{ translateX: x }, { translateY: y + wave }, { scale: interpolate(t, [0, 1], mode === 'in' ? [0.4, 1.2] : [1.2, 0.3]) }],
    };
  });
  return <Animated.View style={[styles.particle, { width: size, height: size, borderRadius: size / 2, backgroundColor: color, shadowColor: color }, a]} />;
}

/** Flux de particules lumineuses : sortant (vers le destinataire), entrant ou convergent. */
export function ParticleStream({ direction, mode = 'out', color = '#fff', count = 28, speed = 1400, spread = 220 }: { direction: 'LEFT' | 'RIGHT'; mode?: 'out' | 'in' | 'converge'; color?: string; count?: number; speed?: number; spread?: number }) {
  const clock = useSharedValue(0);
  useEffect(() => {
    clock.value = withRepeat(withTiming(1, { duration: speed, easing: Easing.linear }), -1, false);
  }, [clock, speed]);
  const dir = direction === 'LEFT' ? -1 : 1;
  const items = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.center}>
        {items.map((i) => (
          <Particle key={i} clock={clock} i={i} n={count} dir={dir} mode={mode} color={color} spread={spread} />
        ))}
      </View>
    </View>
  );
}

/** Grande flèche animée pointant vers le destinataire. */
export function HandoffArrow({ direction, color = '#fff', size = 180 }: { direction: 'LEFT' | 'RIGHT'; color?: string; size?: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withRepeat(withSequence(withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }), withTiming(0, { duration: 420, easing: Easing.in(Easing.cubic) })), -1);
  }, [v]);
  const dir = direction === 'LEFT' ? -1 : 1;
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: dir * v.value * 36 }, { scaleX: dir }], opacity: 0.75 + v.value * 0.25 }));
  return (
    <Animated.View style={a} accessibilityLabel={direction === 'LEFT' ? 'Vers la gauche' : 'Vers la droite'}>
      <Svg width={size} height={size * 0.62} viewBox="0 0 100 62">
        <Path d="M4 31 L60 31 M40 8 L64 31 L40 54" stroke={color} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Path d="M64 31 L96 31 M78 16 L96 31 L78 46" stroke={color} strokeOpacity={0.45} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

/** Flash plein écran (bonne réponse / passe). */
export function Flash({ trigger, color, label }: { trigger: number; color: string; label: string }) {
  const v = useSharedValue(0);
  useEffect(() => {
    if (!trigger) return;
    v.value = withSequence(withTiming(1, { duration: 60 }), withDelay(260, withTiming(0, { duration: 340 })));
  }, [trigger, v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value }));
  const t = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(v.value, [0, 1], [0.6, 1]) }] }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: color }, a]}>
      <Animated.View style={t}>
        <Txt weight="bold" size={96} center>
          {label}
        </Txt>
      </Animated.View>
    </Animated.View>
  );
}

/** Chiffre du compte à rebours avec effet « pop ». */
export function PopNumber({ value, size = 220, color = '#fff' }: { value: string | number; size?: number; color?: string }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = 0;
    v.value = withSpring(1, { damping: 9, stiffness: 180 });
  }, [value, v]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(v.value, [0, 1], [2.2, 1]) }], opacity: interpolate(v.value, [0, 0.4, 1], [0, 1, 1]) }));
  return (
    <Animated.View style={a}>
      <Txt weight="bold" size={size} color={color} center>
        {value}
      </Txt>
    </Animated.View>
  );
}

function ConfettiPiece({ i, clock }: { i: number; clock: SharedValue<number> }) {
  const x0 = seeded(i) * W;
  const drift = (seeded(i + 3) - 0.5) * 120;
  const colors = ['#FF4D6D', '#FFB703', '#06D6A0', '#4CC9F0', '#9B5DE5', '#F15BB5'];
  const c = colors[i % colors.length];
  const delay = seeded(i + 11);
  const a = useAnimatedStyle(() => {
    const t = (clock.value + delay) % 1;
    return {
      transform: [{ translateX: x0 + drift * Math.sin(t * 6) }, { translateY: interpolate(t, [0, 1], [-40, 900]) }, { rotate: `${t * 720 + i * 30}deg` }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: 10, height: 16, borderRadius: 3, backgroundColor: c }, a]} />;
}

export function Confetti({ count = 40 }: { count?: number }) {
  const clock = useSharedValue(0);
  useEffect(() => {
    clock.value = withRepeat(withTiming(1, { duration: 3200, easing: Easing.linear }), -1);
  }, [clock]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: count }, (_, i) => (
        <ConfettiPiece key={i} i={i} clock={clock} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  particle: { position: 'absolute', shadowOpacity: 0.9, shadowRadius: 8, elevation: 4 },
});
