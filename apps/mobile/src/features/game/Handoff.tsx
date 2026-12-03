import { handoffArrowSide, type RoomPublic } from '@fronto/shared';
import React, { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { HandoffArrow, ParticleStream } from '../../animations';
import { play } from '../../audio';
import { haptic } from '../../haptics';
import { act } from '../../net/client';
import { serverNow } from '../../store/app';
import { CircleSeating } from '../../ui/CircleSeating';
import { HoldButton } from '../../ui/HoldButton';
import { Avatar, Button, Pulse, Screen, Txt } from '../../ui/kit';
import { colors, onColor, space } from '../../ui/theme';
import { playerMap, useMe } from '../hooks';

/** Sur le téléphone de jeu : « Passe le téléphone à B ». */
export function TotemHandoffOut({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const h = g.handoff!;
  const map = playerMap(room);
  const to = map.get(h.to)!;
  const from = map.get(h.from);
  const side = handoffArrowSide(room.seating.direction);
  const { width } = useWindowDimensions();
  const [armed, setArmed] = useState(serverNow() >= h.armedAt);
  const fg = onColor(to.color);

  useEffect(() => {
    haptic('handoffOut');
    play('handoff');
  }, [h.requestedAt]);
  useEffect(() => {
    if (armed) return;
    const t = setTimeout(() => setArmed(true), Math.max(0, h.armedAt - serverNow()));
    return () => clearTimeout(t);
  }, [armed, h.armedAt]);

  return (
    <Screen gradient={[to.color, colors.bg]} padded={false}>
      <ParticleStream direction={side} color="#fff" mode="out" />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.xl }}>
        <Animated.View entering={FadeIn} style={{ alignItems: 'center', gap: space.sm }}>
          <Txt size={22} weight="semibold" color={fg}>
            Passe le téléphone à
          </Txt>
          <Animated.View entering={ZoomIn.springify()}>
            <Avatar emoji={to.avatar} color={to.color} size={110} ring />
          </Animated.View>
          <Txt weight="bold" size={Math.min(64, width / Math.max(4, to.nickname.length * 0.6))} color="#fff" center numberOfLines={1} adjustsFontSizeToFit>
            {to.nickname}
          </Txt>
          <Txt size={18} color="#fff" style={{ opacity: 0.9 }}>
            {side === 'LEFT' ? '⬅ à ta gauche' : 'à ta droite ➡'}
          </Txt>
        </Animated.View>
        <HandoffArrow direction={side} size={Math.min(220, width * 0.55)} />
        <CircleSeating order={room.seating.order} players={room.players} direction={room.seating.direction} meId={h.from} size={170} avatarSize={30} showNames={false} comet={{ from: h.from, to: h.to }} highlight={{ holder: h.from, next: h.to }} />
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <HoldButton
            color={to.color}
            label={`Je suis ${to.nickname}`}
            sublabel={armed ? 'maintiens pour confirmer' : 'patiente…'}
            disabled={!armed}
            onComplete={() => void act('handoff:confirm', { toPlayerId: to.id, source: 'TOTEM_HOLD' })}
          />
          {h.remindersSent > 0 ? (
            <Txt color="#fff" weight="semibold">
              {from?.nickname ?? ''}, tends le téléphone à {to.nickname} !
            </Txt>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}

/** Sur le téléphone personnel du destinataire : « Le téléphone arrive ! ». */
export function CompanionIncoming({ room }: { room: RoomPublic }) {
  const h = room.game!.handoff!;
  const map = playerMap(room);
  const from = map.get(h.from)!;
  const me = map.get(h.to)!;
  // côté d'où arrive le téléphone pour le destinataire : inverse du côté de départ
  const side = handoffArrowSide(room.seating.direction) === 'LEFT' ? 'RIGHT' : 'LEFT';
  return (
    <Screen gradient={[me.color, colors.bg]} padded={false}>
      <ParticleStream direction={side} color="#fff" mode="in" />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, padding: space.lg }}>
        <Pulse>
          <Txt size={110}>📱</Txt>
        </Pulse>
        <Txt weight="bold" size={36} center color="#fff">
          Le téléphone arrive !
        </Txt>
        <Txt size={20} center color="#fff">
          {from.nickname} te passe le téléphone de jeu {side === 'RIGHT' ? 'depuis ta droite ➡' : '⬅ depuis ta gauche'}
        </Txt>
        <Button big color="#ffffff" title="J’ai le téléphone ✓" onPress={() => void act('handoff:confirm', { toPlayerId: me.id, source: 'COMPANION' })} />
        <Txt size={14} color="#fff" style={{ opacity: 0.8 }} center>
          Ou maintiens le bouton « Je suis {me.nickname} » sur le téléphone de jeu.
        </Txt>
      </View>
    </Screen>
  );
}

/** Pour les autres joueurs : « A passe le téléphone à B ». */
export function CompanionWatchHandoff({ room }: { room: RoomPublic }) {
  const h = room.game!.handoff!;
  const map = playerMap(room);
  const { meId } = useMe(room);
  const from = map.get(h.from)!;
  const to = map.get(h.to)!;
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl }}>
        <Txt weight="bold" size={26} center>
          {from.nickname} passe le téléphone à {to.nickname}
        </Txt>
        <CircleSeating order={room.seating.order} players={room.players} direction={room.seating.direction} meId={meId} size={300} comet={{ from: h.from, to: h.to }} highlight={{ holder: h.from, next: h.to }} />
        <Txt color={colors.textDim}>Prépare tes indices…</Txt>
      </View>
    </Screen>
  );
}

/** Réception confirmée (sur le Totem et chez le destinataire). */
export function HandoffConfirmed({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const p = playerMap(room).get(g.holderPlayerId)!;
  useEffect(() => {
    haptic('handoffConfirmed');
  }, []);
  return (
    <Screen gradient={[p.color, colors.bg]} padded={false}>
      <ParticleStream direction="LEFT" mode="converge" color="#fff" count={32} speed={900} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <Animated.View entering={ZoomIn.springify().damping(8)}>
          <Txt size={120}>✅</Txt>
        </Animated.View>
        <Txt weight="bold" size={40} color="#fff" center>
          À toi, {p.nickname} !
        </Txt>
      </View>
    </Screen>
  );
}
