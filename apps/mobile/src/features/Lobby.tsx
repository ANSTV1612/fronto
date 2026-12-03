import { isActive, MIN_PLAYERS, ROUND_DURATIONS, TURNS_PER_PLAYER, type GameSettings, type RoomPublic } from '@fronto/shared';
import React from 'react';
import { Alert, Pressable, ScrollView, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { joinUrl } from '../config';
import { act, leaveRoom } from '../net/client';
import { Avatar, Button, Card, Chip, Row, Screen, Toggle, Txt } from '../ui/kit';
import { colors, radius, space } from '../ui/theme';
import { useMe } from './hooks';

const PRESENCE: Record<string, { c: string; t: string }> = {
  CONNECTED: { c: colors.success, t: 'connecté' },
  DISCONNECTED_GRACE: { c: colors.warning, t: 'reconnexion…' },
  LEFT: { c: colors.textMute, t: 'parti' },
  KICKED: { c: colors.danger, t: 'exclu' },
};

export function Lobby({ room }: { room: RoomPublic }) {
  const { meId, isHost } = useMe(room);
  const s = room.settings;
  const players = room.players.filter(isActive);
  const set = (patch: Partial<GameSettings>) => void act('settings:update', { patch });

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 140, gap: space.lg }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Button
            variant="ghost"
            title="← Quitter"
            onPress={() =>
              Alert.alert('Quitter le salon ?', isHost ? "Un autre joueur deviendra l'hôte." : '', [
                { text: 'Annuler', style: 'cancel' },
                { text: 'Quitter', style: 'destructive', onPress: () => void leaveRoom() },
              ])
            }
          />
          <Txt color={colors.textMute}>{players.length} / 12</Txt>
        </Row>

        <Card style={{ alignItems: 'center', gap: space.md }}>
          <Txt color={colors.textDim} weight="medium">
            Code du salon
          </Txt>
          <Txt weight="bold" size={54} style={{ letterSpacing: 10 }} accessibilityLabel={`Code ${room.code.split('').join(' ')}`}>
            {room.code}
          </Txt>
          <View style={{ backgroundColor: '#fff', padding: space.md, borderRadius: radius.md }}>
            <QRCode value={joinUrl(room.code)} size={150} backgroundColor="#fff" color="#0E0B1F" />
          </View>
          <Button
            variant="secondary"
            icon="📤"
            title="Partager le code"
            onPress={() => void Share.share({ message: `Rejoins ma partie FRONTO ! Code : ${room.code}\n${joinUrl(room.code)}` })}
          />
        </Card>

        <View style={{ gap: space.sm }}>
          <Txt weight="bold" size={22}>
            Joueurs
          </Txt>
          {players.map((p, i) => (
            <Animated.View key={p.id} entering={FadeInDown.delay(i * 40).springify()} layout={LinearTransition.springify()}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md }}>
                <Avatar emoji={p.avatar} color={p.color} size={48} ring={p.id === meId} />
                <View style={{ flex: 1 }}>
                  <Txt weight="semibold" size={18}>
                    {p.nickname} {p.id === meId ? '(toi)' : ''}
                  </Txt>
                  <Row gap={6}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: PRESENCE[p.presence]!.c }} />
                    <Txt size={13} color={colors.textMute}>
                      {PRESENCE[p.presence]!.t}
                      {p.isHost ? ' · 👑 hôte' : ''}
                      {p.deviceId === s.totemDeviceId ? ' · 📱 téléphone de jeu' : ''}
                    </Txt>
                  </Row>
                </View>
                {isHost && p.id !== meId ? (
                  <Pressable
                    accessibilityLabel={`Exclure ${p.nickname}`}
                    hitSlop={12}
                    onPress={() =>
                      Alert.alert(`Exclure ${p.nickname} ?`, '', [
                        { text: 'Annuler', style: 'cancel' },
                        { text: 'Exclure', style: 'destructive', onPress: () => void act('room:kick', { playerId: p.id }) },
                      ])
                    }
                  >
                    <Txt size={20}>✖️</Txt>
                  </Pressable>
                ) : null}
              </Card>
            </Animated.View>
          ))}
          {players.length < MIN_PLAYERS ? (
            <Txt color={colors.textMute} center style={{ marginTop: space.sm }}>
              En attente d’au moins un autre joueur…
            </Txt>
          ) : null}
        </View>

        <View style={{ gap: space.md }}>
          <Txt weight="bold" size={22}>
            Réglages {isHost ? '' : '(choisis par l’hôte)'}
          </Txt>
          <Card style={{ gap: space.md }}>
            <Txt weight="semibold">Catégories</Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              {room.categories.map((c) => {
                const on = s.categories.includes(c.id);
                return (
                  <Chip
                    key={c.id}
                    label={`${c.emoji} ${c.label}`}
                    selected={on}
                    onPress={isHost ? () => set({ categories: on ? s.categories.filter((x) => x !== c.id) : [...s.categories, c.id] }) : undefined}
                  />
                );
              })}
            </Row>
            <Txt weight="semibold">Durée d’une manche</Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              {ROUND_DURATIONS.map((d) => (
                <Chip key={d} label={`${d} s`} selected={s.roundDurationSec === d} onPress={isHost ? () => set({ roundDurationSec: d }) : undefined} />
              ))}
            </Row>
            <Txt weight="semibold">Tours par joueur</Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              {TURNS_PER_PLAYER.map((t) => (
                <Chip key={t} label={`${t}`} selected={s.turnsPerPlayer === t} onPress={isHost ? () => set({ turnsPerPlayer: t }) : undefined} />
              ))}
            </Row>
            <Txt weight="semibold">Passes par manche</Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              {[null, 3, 5, 10].map((m) => (
                <Chip key={String(m)} label={m === null ? 'Illimitées' : `${m}`} selected={s.maxSkipsPerRound === m} onPress={isHost ? () => set({ maxSkipsPerRound: m }) : undefined} />
              ))}
            </Row>
            <Txt weight="semibold">Qui commence ?</Txt>
            <Row>
              <Chip label="👑 L’hôte" selected={s.firstPlayer === 'HOST'} onPress={isHost ? () => set({ firstPlayer: 'HOST' }) : undefined} />
              <Chip label="🎲 Au hasard" selected={s.firstPlayer === 'RANDOM'} onPress={isHost ? () => set({ firstPlayer: 'RANDOM' }) : undefined} />
            </Row>
            <Txt weight="semibold">📱 Téléphone de jeu (celui qui circule)</Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              {players.map((p) => (
                <Chip key={p.id} label={`${p.avatar} ${p.nickname}`} color={p.color} selected={s.totemDeviceId === p.deviceId} onPress={isHost ? () => set({ totemDeviceId: p.deviceId }) : undefined} />
              ))}
            </Row>
            {isHost ? (
              <>
                <Toggle label="Afficher le mot sur les autres téléphones" hint="Pratique pour les joueurs éloignés du devineur." value={s.showWordOnCompanions} onChange={(v) => set({ showWordOnCompanions: v })} />
                <Toggle label="Autoriser les contestations" value={s.allowContest} onChange={(v) => set({ allowContest: v })} />
                <Toggle label="Pénalité de -1 par passe" value={s.skipPenalty === -1} onChange={(v) => set({ skipPenalty: v ? -1 : 0 })} />
              </>
            ) : (
              <Txt size={14} color={colors.textMute}>
                Mot visible sur les autres téléphones : {s.showWordOnCompanions ? 'oui' : 'non'} · Contestations : {s.allowContest ? 'oui' : 'non'} · Pénalité passe : {s.skipPenalty === -1 ? '-1' : 'aucune'}
              </Txt>
            )}
          </Card>
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.xl }}>
        {isHost ? (
          <Button big title="Placer les joueurs autour du cercle →" disabled={players.length < MIN_PLAYERS} onPress={() => void act('room:toSeating', {})} />
        ) : (
          <Card style={{ alignItems: 'center' }}>
            <Txt color={colors.textDim}>En attente de l’hôte…</Txt>
          </Card>
        )}
      </View>
    </Screen>
  );
}
