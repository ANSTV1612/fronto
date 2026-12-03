import type { RoomPublic } from '@fronto/shared';
import * as Battery from 'expo-battery';
import { useKeepAwake } from 'expo-keep-awake';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useApp } from '../../store/app';
import { Avatar, Button, Screen, Txt } from '../../ui/kit';
import { colors, space } from '../../ui/theme';
import { playerMap, useMe } from '../hooks';
import { CompanionIncoming, CompanionWatchHandoff, HandoffConfirmed, TotemHandoffOut } from './Handoff';
import { HostControls } from './HostControls';
import { CompanionPlay, TotemPlay } from './Play';
import { CompanionPrepare, TotemPrepare } from './Prepare';
import { RoundSummary } from './Summary';
import { act } from '../../net/client';

function Paused({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const { isHost } = useMe(room);
  const owner = room.players.find((p) => p.deviceId === room.settings.totemDeviceId);
  const reason =
    g.pauseReason === 'TOTEM_OFFLINE'
      ? `Le téléphone de jeu (${owner?.nickname ?? '?'}) a perdu la connexion.`
      : g.pauseReason === 'NOT_ENOUGH_PLAYERS'
        ? 'En attente de joueurs (il en faut au moins 2).'
        : 'L’hôte a mis la partie en pause.';
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <Txt size={90}>⏸️</Txt>
        <Txt weight="bold" size={28} center>
          Pause
        </Txt>
        <Txt color={colors.textDim} center size={18}>
          {reason}
        </Txt>
        {g.pauseReason === 'TOTEM_OFFLINE' ? (
          <Txt color={colors.textMute} center>
            {isHost ? 'Ouvre 👑 pour choisir un autre téléphone de jeu, ou attends son retour.' : 'L’hôte peut choisir un autre téléphone de jeu.'}
          </Txt>
        ) : null}
        {isHost && g.pauseReason === 'HOST' ? <Button big title="▶️ Reprendre" onPress={() => void act('game:resume', {})} /> : null}
      </View>
    </Screen>
  );
}

function BatteryWarning({ isTotem }: { isTotem: boolean }) {
  useEffect(() => {
    if (!isTotem) return;
    Battery.getBatteryLevelAsync()
      .then((lvl) => {
        if (lvl >= 0 && lvl < 0.15) useApp.getState().notify(`Batterie faible (${Math.round(lvl * 100)} %) sur le téléphone de jeu : pense à le brancher.`, 'error');
      })
      .catch(() => {});
  }, [isTotem]);
  return null;
}

export function GameView({ room }: { room: RoomPublic }) {
  useKeepAwake();
  const g = room.game!;
  const { meId, isHost, isTotem } = useMe(room);
  const h = g.handoff;

  let screen: React.ReactNode;
  switch (g.phase) {
    case 'HANDOFF_PENDING':
      screen = isTotem ? <TotemHandoffOut room={room} /> : h?.to === meId ? <CompanionIncoming room={room} /> : <CompanionWatchHandoff room={room} />;
      break;
    case 'HANDOFF_CONFIRMED':
      screen = isTotem || g.holderPlayerId === meId ? <HandoffConfirmed room={room} /> : <CompanionWatchHandoff room={room} />;
      break;
    case 'TURN_PREPARE':
      screen = isTotem && g.currentRound ? <TotemPrepare room={room} /> : <CompanionPrepare room={room} />;
      break;
    case 'COUNTDOWN':
    case 'PLAYING':
      screen = isTotem && g.currentRound ? <TotemPlay room={room} /> : g.currentRound ? <CompanionPlay room={room} /> : null;
      break;
    case 'ROUND_SUMMARY':
      screen = <RoundSummary room={room} />;
      break;
    case 'PAUSED':
      screen = <Paused room={room} />;
      break;
    default:
      screen = <Waiting room={room} />;
  }
  const inRound = g.phase === 'PLAYING' || g.phase === 'COUNTDOWN';
  return (
    <View style={{ flex: 1 }}>
      {screen}
      <BatteryWarning isTotem={isTotem} />
      {isHost && !(isTotem && inRound) ? <HostControls room={room} /> : null}
    </View>
  );
}

function Waiting({ room }: { room: RoomPublic }) {
  const g = room.game!;
  const p = playerMap(room).get(g.holderPlayerId);
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        {p ? <Avatar emoji={p.avatar} color={p.color} size={80} /> : null}
        <Txt color={colors.textDim}>Synchronisation…</Txt>
      </View>
    </Screen>
  );
}
