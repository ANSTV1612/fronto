import { isActive, MIN_PLAYERS, type RoomPublic } from '@fronto/shared';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { act } from '../net/client';
import { Avatar, Button, Card, Row, Screen, Txt } from '../ui/kit';
import { colors, space } from '../ui/theme';
import { CalibrationFlow } from './CalibrationFlow';
import { useMe } from './hooks';

/** Étape commune avant la partie : chacun calibre sur SON téléphone (en parallèle). */
export function Calibration({ room }: { room: RoomPublic }) {
  const { me, isHost } = useMe(room);
  const players = room.players.filter(isActive);
  const ready = players.filter((p) => p.calibrated).length;
  const connected = players.filter((p) => p.presence === 'CONNECTED').length;

  if (me && !me.calibrated) {
    return (
      <Screen>
        <CalibrationFlow onFinish={(profile) => void act('calibration:done', { profile })} />
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 140 }}>
        <Txt weight="bold" size={28} center style={{ marginTop: space.xl }}>
          Calibrage
        </Txt>
        <Txt color={colors.textDim} center>
          {ready}/{players.length} joueurs prêts
        </Txt>
        <Card style={{ gap: space.md }}>
          {players.map((p) => (
            <Row key={p.id} style={{ justifyContent: 'space-between' }}>
              <Row>
                <Avatar emoji={p.avatar} color={p.color} size={40} />
                <Txt weight="medium">{p.nickname}</Txt>
              </Row>
              <Txt>{p.calibrated ? (p.tiltProfile ? '✅ calibré' : '👆 boutons') : '⏳'}</Txt>
            </Row>
          ))}
        </Card>
        <Txt size={14} color={colors.textMute} center>
          Chaque profil est transmis au téléphone de jeu : quand c’est ton tour, il utilise TES réglages.
        </Txt>
      </ScrollView>
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.xl, gap: space.sm }}>
        {isHost ? (
          <>
            <Button big title="🚀 Lancer la partie" disabled={connected < MIN_PLAYERS} onPress={() => void act('game:start', {})} />
            {ready < players.length ? (
              <Txt size={13} color={colors.textMute} center>
                Tu peux lancer même si tout le monde n’a pas fini.
              </Txt>
            ) : null}
            <Button variant="ghost" title="← Revenir au placement" onPress={() => void act('room:toSeating', {})} />
          </>
        ) : (
          <Card style={{ alignItems: 'center' }}>
            <Txt color={colors.textDim}>L’hôte va lancer la partie…</Txt>
          </Card>
        )}
      </View>
    </Screen>
  );
}
