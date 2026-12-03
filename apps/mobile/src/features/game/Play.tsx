import { TiltDetector, type RoomPublic } from '@fronto/shared';
import * as ScreenOrientation from 'expo-screen-orientation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, ZoomIn } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { Flash, PopNumber } from '../../animations';
import { play } from '../../audio';
import { haptic } from '../../haptics';
import { act, submitAnswer } from '../../net/client';
import { useMotion } from '../../sensors/useMotion';
import { serverNow, useApp } from '../../store/app';
import { Avatar, Button, Row, Screen, Txt } from '../../ui/kit';
import { colors, space } from '../../ui/theme';
import { playerMap, useMe, useRemaining } from '../hooks';
import { detectorSettings } from './tilt';

function useLandscape() {
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);
}

/** Totem pendant le compte à rebours et la manche (paysage, sur le front). */
export function TotemPlay({ room }: { room: RoomPublic }) {
  useLandscape();
  const g = room.game!;
  const r = g.currentRound!;
  const deck = r.deck ?? [];
  const guesser = playerMap(room).get(r.guesserId);
  const prefs = useApp((s) => s.prefs);
  const { width, height } = useWindowDimensions();
  const [now, setNow] = useState(serverNow());
  const pending = useApp((s) => s.pendingAnswers.filter((p) => p.roundId === r.id));

  // Curseur local optimiste : max(serveur, réponses en attente).
  const serverCursor = r.cursor;
  const localCursor = useRef(Math.max(serverCursor, ...pending.map((p) => p.cursor + 1)));
  if (serverCursor > localCursor.current) localCursor.current = serverCursor;
  const passes = useRef(r.answers.filter((a) => a.result === 'PASS').length);
  const [, force] = useState(0);
  const [flash, setFlash] = useState<{ n: number; c: string; l: string }>({ n: 0, c: colors.correct, l: '' });
  const [score, setScore] = useState(r.answers.filter((a) => a.result === 'CORRECT').length);

  const startsAt = r.startsAt ?? g.countdownEndsAt ?? now;
  const endsAt = r.endsAt ?? startsAt + room.settings.roundDurationSec * 1000;
  const counting = now < startsAt;
  const over = now >= endsAt;
  const live = !counting && !over;

  const detector = useMemo(() => {
    const { cfg, cal } = detectorSettings(guesser, r.id);
    const d = new TiltDetector(cfg, cal);
    d.reset(Date.now());
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id]);

  // Horloge 20 Hz.
  useEffect(() => {
    const i = setInterval(() => setNow(serverNow()), 50);
    return () => clearInterval(i);
  }, []);

  // Effets sonores/haptiques : tic du compte à rebours, « go », 5 dernières secondes, fin.
  const stage = counting ? 'count' : over ? 'over' : 'live';
  const sec = counting ? Math.ceil((startsAt - now) / 1000) : Math.ceil((endsAt - now) / 1000);
  const prevStage = useRef(stage);
  const prevSec = useRef(sec);
  useEffect(() => {
    if (stage !== prevStage.current) {
      if (stage === 'live') {
        haptic('go');
        play('go');
        detector.reset(Date.now());
      } else if (stage === 'over') {
        haptic('roundEnd');
        play('end');
      }
      prevStage.current = stage;
    } else if (sec !== prevSec.current && (stage === 'count' || (stage === 'live' && sec <= 5))) {
      haptic(stage === 'count' ? 'countdown' : 'tick');
      play('tick');
    }
    prevSec.current = sec;
  }, [stage, sec, detector]);

  const answer = (result: 'CORRECT' | 'PASS') => {
    if (!live) return;
    const max = room.settings.maxSkipsPerRound;
    if (result === 'PASS' && max !== null && passes.current >= max) {
      haptic('error');
      setFlash((f) => ({ n: f.n + 1, c: colors.danger, l: 'PLUS DE PASSES' }));
      return;
    }
    const cursor = localCursor.current;
    if (!deck[cursor]) return;
    submitAnswer({ roundId: r.id, cursor, result, clientTs: serverNow() });
    localCursor.current = cursor + 1;
    if (result === 'PASS') passes.current++;
    else setScore((x) => x + 1);
    haptic(result === 'CORRECT' ? 'correct' : 'pass');
    play(result === 'CORRECT' ? 'correct' : 'pass');
    setFlash((f) => ({ n: f.n + 1, c: result === 'CORRECT' ? colors.correct : colors.pass, l: result === 'CORRECT' ? '✔' : 'PASSE' }));
    detector.reset(Date.now());
    force((x) => x + 1);
  };

  useMotion(live && !prefs.buttonsOnly, (s) => {
    const ev = detector.update(s);
    if (ev) answer(ev);
  });

  const word = deck[localCursor.current]?.word ?? '…';
  const remaining = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const total = Math.max(1, (endsAt - startsAt) / 1000);
  const frac = Math.max(0, Math.min(1, (endsAt - now) / 1000 / total));
  const urgent = remaining <= 5;
  const fontSize = Math.min(height * 0.42, (width * 0.92) / Math.max(4, word.length * 0.58));
  const cat = room.categories.find((c) => c.id === r.category);
  const tap = prefs.tapZones || prefs.buttonsOnly;

  return (
    <View style={{ flex: 1, backgroundColor: urgent && live ? '#3A0D1E' : colors.bg }}>
      {counting ? (
        <View style={styles.center}>
          <Txt color={colors.textDim} size={22}>
            {cat?.emoji} {cat?.label}
          </Txt>
          <PopNumber value={Math.ceil((startsAt - now) / 1000)} size={height * 0.5} />
        </View>
      ) : over ? (
        <View style={styles.center}>
          <Animated.View entering={ZoomIn.springify()}>
            <Txt weight="bold" size={64} center>
              ⏰ Temps écoulé !
            </Txt>
          </Animated.View>
          <Txt size={28} color={colors.textDim}>
            {score} mot{score > 1 ? 's' : ''} trouvé{score > 1 ? 's' : ''}
          </Txt>
        </View>
      ) : (
        <>
          <View style={styles.center}>
            <Animated.View key={localCursor.current} entering={FadeInDown.springify().damping(14)}>
              <Txt weight="bold" size={fontSize} center numberOfLines={2} adjustsFontSizeToFit style={{ paddingHorizontal: space.lg }}>
                {word.toUpperCase()}
              </Txt>
            </Animated.View>
          </View>
          <View style={{ position: 'absolute', top: space.md, left: space.xl, right: space.xl, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt color={colors.textDim} size={18}>
              {cat?.emoji} {cat?.label}
            </Txt>
            <TimerRing frac={frac} label={String(remaining)} urgent={urgent} />
            <Txt weight="bold" size={22} color={colors.correct}>
              ✔ {score}
            </Txt>
          </View>
          {tap ? (
            <>
              <Pressable accessibilityLabel="Passer" onPress={() => answer('PASS')} style={[styles.zone, { top: 0 }]}>
                <Txt size={14} color={colors.pass} style={{ opacity: 0.7 }}>
                  ⬆ PASSER (toucher)
                </Txt>
              </Pressable>
              <Pressable accessibilityLabel="Bonne réponse" onPress={() => answer('CORRECT')} style={[styles.zone, { bottom: 0, justifyContent: 'flex-end' }]}>
                <Txt size={14} color={colors.correct} style={{ opacity: 0.7 }}>
                  ⬇ TROUVÉ (toucher)
                </Txt>
              </Pressable>
            </>
          ) : null}
        </>
      )}
      <Flash trigger={flash.n} color={flash.c} label={flash.l} />
    </View>
  );
}

export function TimerRing({ frac, label, urgent, size = 64 }: { frac: number; label: string; urgent?: boolean; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={6} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={urgent ? colors.danger : colors.accent}
          strokeWidth={6}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - frac)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Txt weight="bold" size={size * 0.36} color={urgent ? colors.danger : '#fff'}>
        {label}
      </Txt>
    </View>
  );
}

/** Téléphones compagnons pendant la manche. */
export function CompanionPlay({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const r = g.currentRound!;
  const { meId } = useMe(room);
  const map = playerMap(room);
  const guesser = map.get(r.guesserId)!;
  const mine = r.guesserId === meId;
  const remainingMs = useRemaining(r.endsAt);
  const startsIn = useRemaining(r.startsAt);
  const total = room.settings.roundDurationSec * 1000;
  const correct = r.answers.filter((a) => a.result === 'CORRECT').length;
  const passes = r.answers.filter((a) => a.result === 'PASS').length;
  const last = r.answers[r.answers.length - 1];
  const amNext = g.nextPlayerId === meId;
  const cat = room.categories.find((c) => c.id === r.category);
  const prevLen = useRef(r.answers.length);
  useEffect(() => {
    if (r.answers.length > prevLen.current && last) haptic(last.result === 'CORRECT' ? 'select' : 'select');
    prevLen.current = r.answers.length;
  }, [r.answers.length, last]);

  if (mine) {
    return (
      <Screen>
        <View style={[styles.center, { gap: space.lg }]}>
          <Txt size={90}>🙈</Txt>
          <Txt weight="bold" size={30} center>
            C’est toi qui devines !
          </Txt>
          <Txt color={colors.textDim} center>
            Pose ce téléphone écran contre la table et utilise le téléphone de jeu sur ton front.
          </Txt>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
        <Row>
          <Avatar emoji={guesser.avatar} color={guesser.color} size={44} />
          <View>
            <Txt weight="bold" size={18}>
              {guesser.nickname} devine
            </Txt>
            <Txt size={13} color={colors.textMute}>
              {cat?.emoji} {cat?.label}
            </Txt>
          </View>
        </Row>
        <TimerRing frac={startsIn > 0 ? 1 : remainingMs / total} label={startsIn > 0 ? '…' : String(Math.ceil(remainingMs / 1000))} urgent={remainingMs < 5000 && startsIn === 0} />
      </Row>
      <View style={[styles.center, { gap: space.md }]}>
        {startsIn > 0 ? (
          <PopNumber value={Math.ceil(startsIn / 1000)} size={160} />
        ) : r.currentWord ? (
          <>
            <Txt color={colors.textMute}>Le mot à faire deviner</Txt>
            <Animated.View key={r.cursor} entering={FadeInUp.springify()}>
              <Txt weight="bold" size={Math.min(64, 520 / Math.max(6, r.currentWord.length))} center>
                {r.currentWord.toUpperCase()}
              </Txt>
            </Animated.View>
          </>
        ) : (
          <Txt weight="bold" size={30} center>
            Fais-lui deviner ! 🗣️
          </Txt>
        )}
        <Row gap={space.xl} style={{ marginTop: space.lg }}>
          <Txt weight="bold" size={28} color={colors.correct}>
            ✔ {correct}
          </Txt>
          <Txt weight="bold" size={28} color={colors.pass}>
            ⏭ {passes}
          </Txt>
        </Row>
      </View>
      <ScrollView style={{ maxHeight: 140 }} contentContainerStyle={{ gap: 4 }}>
        {[...r.answers].reverse().map((a) => (
          <Animated.View key={a.cursor} entering={FadeInDown}>
            <Txt color={a.result === 'CORRECT' ? colors.correct : colors.pass}>
              {a.result === 'CORRECT' ? '✔' : '⏭'} {a.word}
              {a.contested ? '  ⚠️ contesté' : ''}
            </Txt>
          </Animated.View>
        ))}
      </ScrollView>
      <View style={{ gap: space.sm, marginBottom: space.lg, marginTop: space.sm }}>
        {room.settings.allowContest && last && last.result !== 'TIMEOUT' && !last.contested ? (
          <Button variant="secondary" icon="⚠️" title={`Contester « ${last.word} »`} onPress={() => void act('round:contest', { roundId: r.id, cursor: last.cursor })} />
        ) : null}
        {amNext ? (
          <Txt weight="semibold" color={colors.warning} center>
            📱 Tu es le prochain ! Le téléphone va arriver.
          </Txt>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  zone: { position: 'absolute', left: 0, right: 0, height: '38%', alignItems: 'center', justifyContent: 'flex-start', padding: 8 },
});
