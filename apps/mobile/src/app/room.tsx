import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Calibration } from '../features/Calibration';
import { GameView } from '../features/game/GameView';
import { Lobby } from '../features/Lobby';
import { Results } from '../features/Results';
import { Seating } from '../features/Seating';
import { leaveRoom } from '../net/client';
import { useApp } from '../store/app';
import { Button, Screen, Txt } from '../ui/kit';
import { colors, space } from '../ui/theme';

/** Écran unique du salon : l'affichage dépend uniquement de l'état serveur (robuste aux reconnexions). */
export default function RoomScreen() {
  const session = useApp((s) => s.session);
  const room = useApp((s) => s.room);
  if (!session) return <Redirect href="/" />;
  if (!room || room.code !== session.code) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: space.lg }}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Txt color={colors.textDim}>Connexion au salon {session.code}…</Txt>
          <Button variant="ghost" title="Quitter" onPress={() => void leaveRoom()} />
        </View>
      </Screen>
    );
  }
  switch (room.status) {
    case 'LOBBY_OPEN':
      return <Lobby room={room} />;
    case 'SEATING':
      return <Seating room={room} />;
    case 'CALIBRATING':
      return <Calibration room={room} />;
    case 'IN_GAME':
      return <GameView room={room} />;
    case 'FINISHED':
      return <Results room={room} />;
    default:
      return <Redirect href="/" />;
  }
}
