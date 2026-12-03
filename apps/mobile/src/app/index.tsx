import { APP_NAME, AVATARS, NICKNAME_MAX, NICKNAME_MIN, sanitizeNickname } from '@fronto/shared';
import { Redirect, router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { createRoom } from '../net/client';
import { useApp } from '../store/app';
import { Avatar, Button, Row, Screen, Txt } from '../ui/kit';
import { Onboarding } from '../features/Onboarding';
import { colors, fonts, radius, space } from '../ui/theme';

function Logo() {
  const r = useSharedValue(0);
  useEffect(() => {
    r.value = withRepeat(withSequence(withTiming(-8, { duration: 900 }), withTiming(8, { duration: 900 })), -1, true);
  }, [r]);
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}deg` }] }));
  return (
    <View style={{ alignItems: 'center', marginTop: space.xl }}>
      <Animated.View style={[{ width: 92, height: 140, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', shadowColor: colors.primary, shadowOpacity: 0.8, shadowRadius: 30, elevation: 12 }, a]}>
        <Txt weight="bold" size={72}>
          ?
        </Txt>
      </Animated.View>
      <Txt weight="bold" size={56} style={{ marginTop: space.lg, letterSpacing: 4 }}>
        {APP_NAME}
      </Txt>
      <Txt color={colors.textDim} center>
        Le téléphone sur le front, les amis autour.
      </Txt>
    </View>
  );
}

export default function Home() {
  const profile = useApp((s) => s.profile);
  const setProfile = useApp((s) => s.setProfile);
  const session = useApp((s) => s.session);
  const onboardingDone = useApp((s) => s.prefs.onboardingDone);
  const conn = useApp((s) => s.conn);
  const [name, setName] = useState(profile.nickname);
  const [loading, setLoading] = useState(false);

  if (session) return <Redirect href="/room" />;
  if (!onboardingDone) return <Onboarding />;

  const clean = sanitizeNickname(name);
  const valid = clean.length >= NICKNAME_MIN && clean.length <= NICKNAME_MAX;

  const save = () => setProfile({ nickname: clean });

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxxl }} keyboardShouldPersistTaps="handled">
          <Row style={{ justifyContent: 'flex-end', marginTop: space.sm }}>
            <Pressable accessibilityLabel="Réglages" onPress={() => router.push('/settings')} hitSlop={16}>
              <Txt size={28}>⚙️</Txt>
            </Pressable>
          </Row>
          <Logo />
          <Animated.View entering={FadeInDown.delay(150)} style={{ marginTop: space.xxl }}>
            <Txt weight="semibold" color={colors.textDim} style={{ marginBottom: space.sm }}>
              Ton pseudo
            </Txt>
            <TextInput
              testID="nickname-input"
              accessibilityLabel="Ton pseudo"
              value={name}
              onChangeText={setName}
              onBlur={save}
              placeholder="Ex. : Camille"
              placeholderTextColor={colors.textMute}
              maxLength={NICKNAME_MAX}
              autoCorrect={false}
              style={{ backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1.5, borderColor: valid || !name ? colors.border : colors.danger, color: '#fff', fontFamily: fonts.semibold, fontSize: 22, paddingHorizontal: space.lg, paddingVertical: space.md }}
            />
            <Txt weight="semibold" color={colors.textDim} style={{ marginTop: space.lg, marginBottom: space.sm }}>
              Ton avatar
            </Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 6 }}>
              {AVATARS.map((a) => (
                <Pressable key={a} accessibilityLabel={`Avatar ${a}`} onPress={() => setProfile({ avatar: a })}>
                  <Avatar emoji={a} color={a === profile.avatar ? colors.primary : colors.card} size={52} ring={a === profile.avatar} />
                </Pressable>
              ))}
            </ScrollView>
          </Animated.View>
          <Animated.View entering={FadeIn.delay(300)} style={{ gap: space.md, marginTop: space.xxl }}>
            <Button
              big
              testID="create-room"
              title="Créer un salon"
              icon="✨"
              disabled={!valid || conn !== 'connected'}
              loading={loading}
              onPress={async () => {
                save();
                setLoading(true);
                const r = await createRoom();
                setLoading(false);
                if (r.ok) router.replace('/room');
                else useApp.getState().notify(r.error.message, 'error');
              }}
            />
            <Button
              big
              variant="secondary"
              title="Rejoindre un salon"
              icon="🔑"
              disabled={!valid}
              onPress={() => {
                save();
                router.push('/join');
              }}
            />
            {!valid && name.length > 0 ? (
              <Txt size={13} color={colors.danger} center>
                Le pseudo doit faire entre {NICKNAME_MIN} et {NICKNAME_MAX} caractères.
              </Txt>
            ) : null}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
