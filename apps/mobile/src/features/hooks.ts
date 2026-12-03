import type { Player, RoomPublic } from '@fronto/shared';
import { useEffect, useState } from 'react';
import { serverNow, useApp } from '../store/app';

export function useMe(room: RoomPublic) {
  const pid = useApp((s) => s.session?.playerId);
  const deviceId = useApp((s) => s.profile.deviceId);
  const me = room.players.find((p) => p.id === pid);
  return {
    me,
    meId: pid ?? '',
    deviceId,
    isHost: room.hostId === pid,
    isTotem: room.settings.totemDeviceId === deviceId,
  };
}

export function playerMap(room: RoomPublic) {
  return new Map<string, Player>(room.players.map((p) => [p.id, p]));
}

/** Millisecondes restantes jusqu'à un instant serveur (rafraîchi toutes les `every` ms). */
export function useRemaining(until: number | null | undefined, every = 100) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    if (!until) return;
    const i = setInterval(() => setNow(serverNow()), every);
    return () => clearInterval(i);
  }, [until, every]);
  return until ? Math.max(0, until - now) : 0;
}
