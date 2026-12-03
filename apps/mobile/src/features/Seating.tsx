import { isActive, type CircleConflict, type RoomPublic } from '@fronto/shared';
import React, { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { act } from '../net/client';
import { CircleSeating, neighborsText } from '../ui/CircleSeating';
import { Avatar, Button, Card, Chip, Row, Screen, Txt } from '../ui/kit';
import { colors, space } from '../ui/theme';
import { playerMap, useMe } from './hooks';

function conflictText(c: CircleConflict, name: (id: string) => string) {
  switch (c.kind) {
    case 'MISSING_DECLARATION':
      return `${name(c.playerId)} n’a pas encore répondu.`;
    case 'DUPLICATE_LEFT':
      return `${c.claimedBy.map(name).join(' et ')} disent tous avoir ${name(c.leftId)} à leur gauche.`;
    case 'SELF':
      return `${name(c.playerId)} s’est désigné lui-même.`;
    case 'UNKNOWN_PLAYER':
      return 'Un voisin déclaré a quitté le salon.';
    case 'SUBCYCLE':
      return `Le cercle est coupé en plusieurs groupes (${c.cycle.map(name).join(' → ')}).`;
  }
}

export function Seating({ room }: { room: RoomPublic }) {
  const { me, meId, isHost } = useMe(room);
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<'assisted' | 'manual'>('assisted');
  const players = room.players.filter(isActive);
  const map = playerMap(room);
  const name = (id: string) => map.get(id)?.nickname ?? '?';
  const declared = players.filter((p) => p.declaredLeft).length;
  const nb = neighborsText(room.seating.order, room.players, meId, room.seating.direction);
  const size = Math.min(width - 2 * space.lg, 380);

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 160, gap: space.lg }}>
        <Row style={{ justifyContent: 'space-between' }}>
          {isHost ? <Button variant="ghost" title="← Lobby" onPress={() => void act('room:backToLobby', {})} /> : <View />}
          <Txt color={colors.textMute}>Salon {room.code}</Txt>
        </Row>
        <Txt weight="bold" size={28} center>
          Qui est assis où ?
        </Txt>
        <Txt color={colors.textDim} center>
          Asseyez-vous en cercle. Le jeu doit savoir à qui passer le téléphone.
        </Txt>

        <Card style={{ gap: space.md }}>
          <Txt weight="semibold" size={18}>
            Qui est assis à ta <Txt weight="bold" color={colors.warning} size={18}>gauche</Txt> ?
          </Txt>
          <Row style={{ flexWrap: 'wrap' }} gap={space.md}>
            {players
              .filter((p) => p.id !== meId)
              .map((p) => (
                <Pressable key={p.id} accessibilityLabel={`${p.nickname} est à ma gauche`} onPress={() => void act('seating:declareLeft', { leftPlayerId: p.id })} style={{ alignItems: 'center', width: 70 }}>
                  <Avatar emoji={p.avatar} color={p.color} size={52} ring={me?.declaredLeft === p.id} />
                  <Txt size={12} numberOfLines={1} color={me?.declaredLeft === p.id ? '#fff' : colors.textDim} weight={me?.declaredLeft === p.id ? 'bold' : 'regular'}>
                    {p.nickname}
                  </Txt>
                </Pressable>
              ))}
          </Row>
          <Txt size={13} color={colors.textMute}>
            {declared}/{players.length} joueurs ont répondu
          </Txt>
        </Card>

        <View style={{ alignItems: 'center' }}>
          <CircleSeating
            order={room.seating.order}
            players={room.players}
            direction={room.seating.direction}
            meId={meId}
            size={size}
            editable={isHost && mode === 'manual'}
            onReorder={(order) => void act('seating:set', { order, direction: room.seating.direction })}
          />
        </View>
        <Card style={{ gap: 4 }}>
          <Txt>
            ⬅️ À ta gauche : <Txt weight="bold">{nb.left}</Txt>
          </Txt>
          <Txt>
            ➡️ À ta droite : <Txt weight="bold">{nb.right}</Txt>
          </Txt>
          <Txt>
            📱 Tu passeras le téléphone à : <Txt weight="bold" color={colors.warning}>{nb.next}</Txt>
          </Txt>
        </Card>

        {room.seatingConflicts.length ? (
          <Card style={{ borderColor: colors.danger, gap: 6 }}>
            <Txt weight="bold" color={colors.danger}>
              Le cercle ne se referme pas :
            </Txt>
            {room.seatingConflicts.map((c, i) => (
              <Txt key={i} size={14}>
                • {conflictText(c, name)}
              </Txt>
            ))}
          </Card>
        ) : null}

        {isHost ? (
          <Card style={{ gap: space.md }}>
            <Txt weight="semibold">Outils de l’hôte</Txt>
            <Row>
              <Chip label="🧭 Assisté" selected={mode === 'assisted'} onPress={() => setMode('assisted')} />
              <Chip label="✋ Manuel (glisser)" selected={mode === 'manual'} onPress={() => setMode('manual')} />
            </Row>
            {mode === 'assisted' ? (
              <Button variant="secondary" icon="🔄" title={`Construire le cercle (${declared}/${players.length})`} onPress={() => void act('seating:applyDeclarations', {})} />
            ) : (
              <Txt size={14} color={colors.textMute}>
                Glisse un avatar vers une autre place, ou touche deux avatars pour les échanger.
              </Txt>
            )}
            <Row>
              <Chip
                label="↻ Horaire"
                selected={room.seating.direction === 'CLOCKWISE'}
                onPress={() => void act('seating:set', { order: room.seating.order, direction: 'CLOCKWISE' })}
              />
              <Chip
                label="↺ Antihoraire"
                selected={room.seating.direction === 'COUNTER_CLOCKWISE'}
                onPress={() => void act('seating:set', { order: room.seating.order, direction: 'COUNTER_CLOCKWISE' })}
              />
            </Row>
          </Card>
        ) : null}
      </ScrollView>
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.xl }}>
        {isHost ? (
          <Button big title="Valider le cercle ✓" onPress={() => void act('seating:confirm', {})} />
        ) : (
          <Card style={{ alignItems: 'center' }}>
            <Txt color={colors.textDim}>L’hôte valide le cercle…</Txt>
          </Card>
        )}
      </View>
    </Screen>
  );
}
