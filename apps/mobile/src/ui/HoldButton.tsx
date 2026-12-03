import React, { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { haptic } from '../haptics';
import { Txt } from './kit';
import { onColor } from './theme';

const ACircle = Animated.createAnimatedComponent(Circle);

/**
 * Bouton à maintenir (0,8 s par défaut) avec jauge circulaire.
 * Évite les confirmations accidentelles lors du passage du téléphone.
 */
export function HoldButton({
  label,
  sublabel,
  color,
  onComplete,
  disabled,
  holdMs = 800,
  size = 168,
}: {
  label: string;
  sublabel?: string;
  color: string;
  onComplete: () => void;
  disabled?: boolean;
  holdMs?: number;
  size?: number;
}) {
  const p = useSharedValue(0);
  const scale = useSharedValue(1);
  const done = useRef(false);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  useEffect(() => () => {
    if (ticker.current) clearInterval(ticker.current);
  }, []);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (ticker.current) clearInterval(ticker.current);
    onComplete();
  };

  const start = () => {
    if (disabled) return;
    done.current = false;
    scale.value = withSpring(0.94);
    haptic('select');
    ticker.current = setInterval(() => haptic('tick'), 160);
    p.value = withTiming(1, { duration: holdMs, easing: Easing.linear }, (fin) => {
      if (fin) runOnJS(finish)();
    });
  };
  const stop = () => {
    if (ticker.current) clearInterval(ticker.current);
    scale.value = withSpring(1);
    if (!done.current) {
      cancelAnimation(p);
      p.value = withTiming(0, { duration: 200 });
    }
  };

  const ap = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.value) }));
  const as = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const fg = onColor(color);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. Maintenir appuyé pour confirmer.`}
      accessibilityState={{ disabled: !!disabled }}
      onPressIn={start}
      onPressOut={stop}
      disabled={disabled}
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <Animated.View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, as]}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.25)" strokeWidth={stroke} fill={color} />
          <ACircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke="#fff"
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c} ${c}`}
            animatedProps={ap}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={{ alignItems: 'center', paddingHorizontal: 12 }}>
          <Txt weight="bold" size={size / 7} color={fg} center numberOfLines={2} adjustsFontSizeToFit>
            {label}
          </Txt>
          {sublabel ? (
            <Txt size={13} color={fg} center style={{ opacity: 0.85 }}>
              {sublabel}
            </Txt>
          ) : null}
        </View>
      </Animated.View>
    </Pressable>
  );
}
