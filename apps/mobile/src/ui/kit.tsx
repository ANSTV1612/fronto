import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { haptic } from '../haptics';
import { colors, fonts, gradients, motion, onColor, radius, space } from './theme';

export function Screen({ children, style, padded = true, gradient = gradients.night }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean; gradient?: readonly [string, string, ...string[]] }) {
  return (
    <LinearGradient colors={gradient} style={{ flex: 1 }}>
      <SafeAreaView style={[{ flex: 1 }, padded && { paddingHorizontal: space.lg }, style]}>{children}</SafeAreaView>
    </LinearGradient>
  );
}

type TxtProps = TextProps & { size?: number; weight?: keyof typeof fonts; color?: string; center?: boolean; style?: StyleProp<TextStyle> };
export function Txt({ size = 16, weight = 'regular', color = colors.text, center, style, ...rest }: TxtProps) {
  return <Text {...rest} style={[{ fontFamily: fonts[weight], fontSize: size, color, textAlign: center ? 'center' : undefined }, style]} />;
}

const APressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  style,
  big,
  color,
  accessibilityHint,
  testID,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
  big?: boolean;
  color?: string;
  accessibilityHint?: string;
  testID?: string;
}) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const off = disabled || loading;
  const grad: readonly [string, string] =
    color ? [color, color] : variant === 'danger' ? [colors.danger, '#B5179E'] : variant === 'primary' ? gradients.primary : [colors.card, colors.card];
  const fg = color ? onColor(color) : colors.text;
  return (
    <APressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      testID={testID}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPressIn={() => (s.value = withSpring(0.95, motion.spring))}
      onPressOut={() => (s.value = withSpring(1, motion.spring))}
      onPress={() => {
        haptic('select');
        onPress?.();
      }}
      style={[a, { opacity: off ? 0.45 : 1 }, style]}
    >
      {variant === 'ghost' ? (
        <View style={[styles.btn, big && styles.btnBig, { backgroundColor: 'transparent' }]}>
          <Txt weight="semibold" size={big ? 20 : 17} color={colors.textDim}>
            {icon ? `${icon}  ` : ''}
            {title}
          </Txt>
        </View>
      ) : (
        <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.btn, big && styles.btnBig, variant === 'secondary' && styles.btnSecondary]}>
          {loading ? (
            <ActivityIndicator color={fg} />
          ) : (
            <Txt weight="bold" size={big ? 22 : 17} color={fg}>
              {icon ? `${icon}  ` : ''}
              {title}
            </Txt>
          )}
        </LinearGradient>
      )}
    </APressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Avatar({ emoji, color, size = 56, ring, dim, label }: { emoji: string; color: string; size?: number; ring?: boolean; dim?: boolean; label?: string }) {
  return (
    <View accessibilityLabel={label} style={{ alignItems: 'center', opacity: dim ? 0.35 : 1 }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: ring ? 4 : 0,
          borderColor: '#fff',
          shadowColor: color,
          shadowOpacity: 0.6,
          shadowRadius: 12,
          elevation: 6,
        }}
      >
        <Text style={{ fontSize: size * 0.52 }}>{emoji}</Text>
      </View>
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: space.sm }}>
      <View style={{ flex: 1, paddingRight: space.md }}>
        <Txt weight="medium">{label}</Txt>
        {hint ? (
          <Txt size={13} color={colors.textMute}>
            {hint}
          </Txt>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={(v) => {
          haptic('select');
          onChange(v);
        }}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor="#fff"
      />
    </Row>
  );
}

export function Chip({ label, selected, onPress, color = colors.primary }: { label: string; selected?: boolean; onPress?: () => void; color?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      disabled={!onPress}
      onPress={() => {
        haptic('select');
        onPress?.();
      }}
      style={{
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radius.pill,
        backgroundColor: selected ? color : colors.card,
        borderWidth: 1.5,
        borderColor: selected ? color : colors.border,
        minHeight: 40,
        justifyContent: 'center',
      }}
    >
      <Txt weight="medium" size={15} color={selected ? onColor(color) : colors.textDim}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function Pulse({ children, scale = 1.06, duration = 700 }: { children: React.ReactNode; scale?: number; duration?: number }) {
  const v = useSharedValue(1);
  useEffect(() => {
    v.value = withRepeat(withSequence(withTiming(scale, { duration }), withTiming(1, { duration })), -1);
  }, [v, scale, duration]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }));
  return <Animated.View style={a}>{children}</Animated.View>;
}

export const styles = StyleSheet.create({
  btn: { minHeight: 56, borderRadius: radius.pill, paddingHorizontal: space.xl, alignItems: 'center', justifyContent: 'center' },
  btnBig: { minHeight: 68 },
  btnSecondary: { borderWidth: 1.5, borderColor: colors.border },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colors.border },
});
