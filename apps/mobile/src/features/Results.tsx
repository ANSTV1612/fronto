import { ranking, type RoomPublic } from '@fronto/shared';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { Confetti } from '../animations';
import { play } from '../audio';
import { haptic } from '../haptics';
import { act, leaveRoom } from '../net/client';
import { Avatar, Button, Card, Row, Screen, Txt } from '../ui/kit';
import { colors, space } from '../ui/theme';
import { playerMap, useMe } from './hooks';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Results({ room }: { room: RoomPublic }) {
  const g = room.game;
  const { meId, isHost } = useMe(room);
  const map = playerMap(room);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    haptic('handoffConfirmed');
    play('end');
  }, []);
  if (!g) return null;
  const rank = ranking(g.scores);
  const podium = rank.slice(0, 3);

  // Statistiques
  const rounds = g.history;
  const best = [...rounds].sort((a, b) => b.answers.filter((x) => x.result === 'CORRECT').length - a.answers.filter((x) => x.result === 'CORRECT').length)[0];
  let fastest: { word: string; ms: number; who: string } | null = null;
  for (const r of rounds) {
    let prev = r.startsAt ?? 0;
    for (const a of r.answers) {
      const ms = a.serverTs - prev;
      if (a.result === 'CORRECT' && ms > 0 && (!fastest || ms < fastest.ms)) fastest = { word: a.word, ms, who: r.guesserId };
      prev = a.serverTs;
    }
  }
  const totalPasses = rounds.reduce((s, r) => s + r.answers.filter((a) => a.result === 'PASS').length, 0);

  return (
    <Screen padded={false}>
      <Confetti />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 160 }}>
        <Txt weight="bold" size={36} center style={{ marginTop: space.xl }}>
          🏆 Résultats
        </Txt>
        <Row style={{ justifyContent: 'center', alignItems: 'flex-end' }} gap={space.md}>
          {[1, 0, 2].map((i) => {
            const e = podium[i];
            if (!e) return <View key={i} style={{ width: 96 }} />;
            const p = map.get(e.playerId)!;
            const h = [150, 110, 80][e.rank - 1] ?? 70;
            return (
              <Animated.View key={i} entering={FadeInUp.delay(300 + i * 250).springify()} style={{ alignItems: 'center', width: 96 }}>
                <Avatar emoji={p.avatar} color={p.color} size={e.rank === 1 ? 72 : 56} ring={p.id === meId} />
                <Txt weight="bold" numberOfLines={1}>
                  {p.nickname}
                </Txt>
                <View style={{ height: h, width: 90, backgroundColor: p.color, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', paddingTop: 8 }}>
                  <Txt size={30}>{MEDALS[e.rank - 1] ?? ''}</Txt>
                  <Txt weight="bold" size={22} color="#14102A">
                    {e.score}
                  </Txt>
                </View>
              </Animated.View>
            );
          })}
        </Row>

        <Card style={{ gap: space.sm }}>
          {rank.map((e, i) => {
            const p = map.get(e.playerId);
            if (!p) return null;
            const theirRounds = rounds.filter((r) => r.guesserId === p.id);
            return (
              <Animated.View key={e.playerId} entering={FadeInDown.delay(800 + i * 80)}>
                <Pressable onPress={() => setOpen(open === p.id ? null : p.id)} accessibilityLabel={`${p.nickname}, ${e.score} points, voir l’historique`}>
                  <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
                    <Row>
                      <Txt weight="bold" style={{ width: 28 }}>
                        {e.rank}.
                      </Txt>
                      <Avatar emoji={p.avatar} color={p.color} size={36} />
                      <Txt weight={p.id === meId ? 'bold' : 'medium'}>{p.nickname}</Txt>
                    </Row>
                    <Txt weight="bold" size={20}>
                      {e.score} pt{Math.abs(e.score) > 1 ? 's' : ''} {open === p.id ? '▴' : '▾'}
                    </Txt>
                  </Row>
                </Pressable>
                {open === p.id
                  ? theirRounds.map((r) => (
                      <View key={r.id} style={{ paddingLeft: 40, paddingBottom: 6 }}>
                        <Txt size={13} color={colors.textMute}>
                          Manche {r.index + 1} · {room.categories.find((c) => c.id === r.category)?.label}
                        </Txt>
                        <Txt size={14} color={colors.textDim}>
                          {r.answers.map((a) => `${a.result === 'CORRECT' ? '✅' : a.result === 'PASS' ? '⏭️' : '⏰'} ${a.word}`).join('   ')}
                        </Txt>
                      </View>
                    ))
                  : null}
              </Animated.View>
            );
          })}
        </Card>

        <Card style={{ gap: 6 }}>
          <Txt weight="bold" size={18}>
            📊 Le saviez-vous ?
          </Txt>
          {best ? (
            <Txt>
              Meilleure manche : <Txt weight="bold">{map.get(best.guesserId)?.nickname}</Txt> avec {best.answers.filter((a) => a.result === 'CORRECT').length} mots
            </Txt>
          ) : null}
          {fastest ? (
            <Txt>
              Mot le plus rapide : <Txt weight="bold">« {fastest.word} »</Txt> en {(fastest.ms / 1000).toFixed(1)} s ({map.get(fastest.who)?.nickname})
            </Txt>
          ) : null}
          <Txt>Passes au total : {totalPasses}</Txt>
        </Card>
      </ScrollView>
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.xl, gap: space.sm }}>
        {isHost ? <Button big title="🔁 Revanche" onPress={() => void act('game:rematch', {})} /> : <Txt center color={colors.textDim}>L’hôte peut lancer une revanche.</Txt>}
        <Button variant="ghost" title="Quitter le salon" onPress={() => void leaveRoom()} />
      </View>
    </Screen>
  );
}
