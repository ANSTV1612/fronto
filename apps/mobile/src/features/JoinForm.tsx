import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@fronto/shared';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { haptic } from '../haptics';
import { joinRoom } from '../net/client';
import { useApp } from '../store/app';
import { Button, Row, Screen, Txt } from '../ui/kit';
import { colors, fonts, radius, space } from '../ui/theme';

export function JoinForm({ initialCode = '' }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode.toUpperCase().slice(0, ROOM_CODE_LENGTH));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const conn = useApp((s) => s.conn);
  const nickname = useApp((s) => s.profile.nickname);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const tried = useRef(false);

  const submit = async (c = code) => {
    if (c.length !== ROOM_CODE_LENGTH) return;
    if (nickname.length < 2) {
      router.replace('/');
      useApp.getState().notify("Choisis d'abord ton pseudo.", 'error');
      return;
    }
    setLoading(true);
    setError(null);
    const r = await joinRoom(c);
    setLoading(false);
    if (r.ok) {
      haptic('handoffConfirmed');
      router.replace('/room');
    } else {
      haptic('error');
      setError(r.error.message);
      shake.value = withSequence(withTiming(-12, { duration: 50 }), withTiming(12, { duration: 50 }), withTiming(-8, { duration: 50 }), withTiming(0, { duration: 50 }));
    }
  };

  useEffect(() => {
    if (initialCode && conn === 'connected' && !tried.current) {
      tried.current = true;
      void submit(initialCode.toUpperCase());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn, initialCode]);

  return (
    <Screen>
      <Row style={{ marginTop: space.md }}>
        <Button variant="ghost" title="← Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Row>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
        <Txt weight="bold" size={34} center>
          Code du salon
        </Txt>
        <Pressable onPress={() => input.current?.focus()} accessibilityLabel="Saisir le code du salon">
          <Animated.View style={[{ flexDirection: 'row', justifyContent: 'center', gap: space.sm }, shakeStyle]}>
            {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
              <View
                key={i}
                style={{
                  width: 56,
                  height: 72,
                  borderRadius: radius.md,
                  backgroundColor: colors.card,
                  borderWidth: 2,
                  borderColor: i === code.length ? colors.primary : error ? colors.danger : colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt weight="bold" size={36}>
                  {code[i] ?? ''}
                </Txt>
              </View>
            ))}
          </Animated.View>
        </Pressable>
        <TextInput
          ref={input}
          autoFocus={!initialCode}
          value={code}
          onChangeText={(t) => {
            const c = t
              .toUpperCase()
              .split('')
              .filter((ch) => ROOM_CODE_ALPHABET.includes(ch))
              .join('')
              .slice(0, ROOM_CODE_LENGTH);
            setCode(c);
            setError(null);
            if (c.length === ROOM_CODE_LENGTH) void submit(c);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={ROOM_CODE_LENGTH}
          style={{ position: 'absolute', opacity: 0, height: 1, width: 1, fontFamily: fonts.bold }}
        />
        {error ? (
          <Txt color={colors.danger} center weight="medium">
            {error}
          </Txt>
        ) : (
          <Txt color={colors.textMute} center>
            Demande le code à l’hôte ou scanne son QR code.
          </Txt>
        )}
        <Button big title="Rejoindre" loading={loading} disabled={code.length !== ROOM_CODE_LENGTH || conn !== 'connected'} onPress={() => submit()} />
        <Button big variant="secondary" icon="📷" title="Scanner le QR code" onPress={() => router.push('/scan')} />
      </View>
    </Screen>
  );
}
