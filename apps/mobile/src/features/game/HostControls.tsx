import { isActive, type RoomPublic } from '@fronto/shared';
import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { act } from '../../net/client';
import { serverNow } from '../../store/app';
import { Avatar, Button, Card, Row, Txt } from '../../ui/kit';
import { colors, radius, space } from '../../ui/theme';
import { playerMap, useRemaining } from '../hooks';

export function HostControls({ room }: { room: RoomPublic }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const g = room.game!;
  const h = g.handoff;
  const map = playerMap(room);
  useRemaining(g.phase === 'HANDOFF_PENDING' ? h?.hostOptionsAt : null, 1000);
  const handoffStuck = g.phase === 'HANDOFF_PENDING' && !!h && serverNow() >= h.hostOptionsAt;
  const canPause = ['TURN_PREPARE', 'ROUND_SUMMARY', 'HANDOFF_PENDING', 'HANDOFF_CONFIRMED'].includes(g.phase);
  const totemOwner = room.players.find((p) => p.deviceId === room.settings.totemDeviceId);

  return (
    <>
      {handoffStuck && !open ? (
        <View style={{ position: 'absolute', bottom: insets.bottom + 16, left: space.lg, right: space.lg }}>
          <Card style={{ gap: space.sm, borderColor: colors.warning }}>
            <Txt weight="semibold" center>
              {map.get(h!.to)?.nickname} ne confirme pas la réception…
            </Txt>
            <Row style={{ justifyContent: 'center' }}>
              <Button variant="secondary" title="Sauter son tour" onPress={() => void act('handoff:skip', {})} />
              <Button title="Forcer" onPress={() => void act('handoff:force', {})} />
            </Row>
          </Card>
        </View>
      ) : null}
      <Pressable accessibilityLabel="Contrôles de l’hôte" onPress={() => setOpen(true)} style={{ position: 'absolute', top: insets.top + 8, right: 12, backgroundColor: colors.card, borderRadius: radius.pill, padding: 10, borderWidth: 1, borderColor: colors.border }}>
        <Txt size={20}>👑</Txt>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' }} onPress={() => setOpen(false)} />
        <View style={{ backgroundColor: colors.bg2, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.lg, paddingBottom: insets.bottom + space.lg, gap: space.md, maxHeight: '80%' }}>
          <Txt weight="bold" size={22}>
            👑 Contrôles de l’hôte
          </Txt>
          <ScrollView contentContainerStyle={{ gap: space.md }}>
            {g.phase === 'PAUSED' ? (
              <Button title="▶️ Reprendre la partie" onPress={() => void act('game:resume', {}).then(() => setOpen(false))} />
            ) : (
              <Button variant="secondary" title="⏸ Mettre en pause" disabled={!canPause} onPress={() => void act('game:pause', {}).then(() => setOpen(false))} />
            )}
            {g.phase === 'HANDOFF_PENDING' ? (
              <Row>
                <Button variant="secondary" title="⏭ Sauter le destinataire" onPress={() => void act('handoff:skip', {}).then(() => setOpen(false))} style={{ flex: 1 }} />
                <Button variant="secondary" title="✓ Forcer" onPress={() => void act('handoff:force', {}).then(() => setOpen(false))} style={{ flex: 1 }} />
              </Row>
            ) : null}
            <Txt weight="semibold">📱 Changer de téléphone de jeu</Txt>
            <Txt size={13} color={colors.textMute}>
              Actuel : {totemOwner?.nickname ?? '?'}. Utile si ce téléphone n’a plus de batterie ou plus de réseau.
            </Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              {room.players
                .filter((p) => isActive(p) && p.presence === 'CONNECTED' && p.deviceId !== room.settings.totemDeviceId)
                .map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityLabel={`Utiliser le téléphone de ${p.nickname}`}
                    onPress={() =>
                      Alert.alert(`Utiliser le téléphone de ${p.nickname} ?`, 'Il deviendra le téléphone qui circule.', [
                        { text: 'Annuler', style: 'cancel' },
                        { text: 'Oui', onPress: () => void act('totem:transfer', { deviceId: p.deviceId }).then(() => setOpen(false)) },
                      ])
                    }
                    style={{ alignItems: 'center', width: 72 }}
                  >
                    <Avatar emoji={p.avatar} color={p.color} size={46} />
                    <Txt size={12} numberOfLines={1}>
                      {p.nickname}
                    </Txt>
                  </Pressable>
                ))}
            </Row>
            <Button
              variant="danger"
              title="⏹ Terminer la partie"
              onPress={() =>
                Alert.alert('Terminer la partie ?', 'Les scores actuels seront affichés.', [
                  { text: 'Annuler', style: 'cancel' },
                  { text: 'Terminer', style: 'destructive', onPress: () => void act('game:abort', {}).then(() => setOpen(false)) },
                ])
              }
            />
            <Button variant="ghost" title="Fermer" onPress={() => setOpen(false)} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
