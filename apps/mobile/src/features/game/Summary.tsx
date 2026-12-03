import { roundPoints, type RoomPublic } from '@fronto/shared';
import React from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { act } from '../../net/client';
import { Avatar, Button, Card, Row, Screen, Txt } from '../../ui/kit';
import { colors, space } from '../../ui/theme';
import { playerMap, useMe, useRemaining } from '../hooks';

export function RoundSummary({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const r = g.currentRound ?? g.history[g.history.length - 1];
  const { meId, isHost, isTotem } = useMe(room);
  const map = playerMap(room);
  const remaining = useRemaining(g.summaryEndsAt);
  if (!r) return null;
  const guesser = map.get(r.guesserId)!;
  const pts = roundPoints(r.answers, room.settings.skipPenalty);
  const canContest = room.settings.allowContest && r.guesserId !== meId;
  const nextName = g.nextPlayerId ? map.get(g.nextPlayerId)?.nickname : null;

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: space.sm, marginTop: space.xl }}>
        <Avatar emoji={guesser.avatar} color={guesser.color} size={64} />
        <Txt weight="bold" size={24} center>
          Manche de {guesser.nickname}
        </Txt>
        <Animated.View entering={ZoomIn.springify()}>
          <Txt weight="bold" size={64} color={colors.correct}>
            +{pts}
          </Txt>
        </Animated.View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.sm, paddingVertical: space.lg }}>
        {r.answers.map((a, i) => (
          <Animated.View key={a.cursor} entering={FadeInDown.delay(i * 60)}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, gap: space.md }}>
              <Txt size={22}>{a.result === 'CORRECT' ? '✅' : a.result === 'PASS' ? '⏭️' : '⏰'}</Txt>
              <View style={{ flex: 1 }}>
                <Txt weight="semibold" size={18} style={{ textDecorationLine: a.contestResolution === 'REVERSED' ? 'line-through' : 'none' }}>
                  {a.word}
                </Txt>
                {a.contested ? (
                  <Txt size={12} color={colors.warning}>
                    ⚠️ contesté par {map.get(a.contestedBy ?? '')?.nickname ?? '?'}
                    {a.contestResolution === 'REVERSED' ? ' · annulé' : a.contestResolution === 'UPHELD' ? ' · validé' : ''}
                  </Txt>
                ) : null}
              </View>
              {canContest && !a.contested && a.result !== 'TIMEOUT' ? <Button variant="ghost" title="⚠️" accessibilityHint="Contester ce mot" onPress={() => void act('round:contest', { roundId: r.id, cursor: a.cursor })} /> : null}
              {isHost && a.contested && !a.contestResolution ? (
                <Row gap={4}>
                  <Button variant="secondary" title="Valider" onPress={() => void act('round:resolveContest', { roundId: r.id, cursor: a.cursor, resolution: 'UPHELD' })} />
                  <Button variant="danger" title="Annuler" onPress={() => void act('round:resolveContest', { roundId: r.id, cursor: a.cursor, resolution: 'REVERSED' })} />
                </Row>
              ) : null}
            </Card>
          </Animated.View>
        ))}
        {!r.answers.length ? (
          <Txt color={colors.textMute} center>
            Aucun mot joué.
          </Txt>
        ) : null}
      </ScrollView>
      <View style={{ gap: space.sm, marginBottom: space.lg }}>
        {nextName ? (
          <Txt center color={colors.textDim}>
            Ensuite : {nextName} · passage dans {Math.ceil(remaining / 1000)} s
          </Txt>
        ) : (
          <Txt center color={colors.textDim}>
            Dernière manche ! Résultats dans {Math.ceil(remaining / 1000)} s
          </Txt>
        )}
        {isTotem || isHost ? <Button big title="Continuer →" onPress={() => void act('summary:continue', {})} /> : null}
      </View>
    </Screen>
  );
}
