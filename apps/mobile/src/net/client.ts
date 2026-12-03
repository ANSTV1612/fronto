import {
  computeClockOffset,
  type Ack,
  type C2SEvent,
  type C2SInput,
  type ClockSample,
  type HapticCue,
  type JoinResult,
  type RoomPublic,
} from '@fronto/shared';
import * as Crypto from 'expo-crypto';
import { io, type Socket } from 'socket.io-client';
import { play } from '../audio';
import { getServerUrl } from '../config';
import { haptic } from '../haptics';
import { useApp, type PendingAnswer } from '../store/app';

let socket: Socket | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(cue: HapticCue) => void>();

const OFFLINE: Ack<never> = { ok: false, error: { code: 'INTERNAL', message: 'Pas de connexion au serveur. Nouvelle tentative…' } };

export function onServerCue(fn: (cue: HapticCue) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getSocket() {
  return socket;
}

/** Ferme la connexion courante et se reconnecte (ex. après changement d'URL serveur). */
export function reconnect() {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
  return connect();
}

export function connect() {
  if (socket) return socket;
  useApp.setState({ conn: 'connecting' });
  socket = io(getServerUrl(), {
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
    timeout: 20_000,
  });

  socket.on('connect', async () => {
    useApp.setState({ conn: 'connected', everConnected: true });
    await syncClock(5);
    await resumeIfNeeded();
  });
  socket.on('disconnect', () => useApp.setState({ conn: 'disconnected' }));
  socket.on('connect_error', () => useApp.setState({ conn: 'disconnected' }));

  socket.on('room:snapshot', ({ room, serverTime }: { room: RoomPublic; serverTime: number }) => {
    const st = useApp.getState();
    if (st.session && room.code !== st.session.code) return;
    if (st.room && st.room.code === room.code && room.stateVersion < st.room.stateVersion) return;
    // Recalage grossier de l'horloge si aucune synchro fine n'a eu lieu.
    if (st.clockOffset === 0) useApp.setState({ clockOffset: serverTime - Date.now() });
    useApp.setState({ room });
    prunePending(room);
  });

  socket.on('fx:haptic', ({ cue }: { cue: HapticCue }) => {
    switch (cue) {
      case 'incoming':
        haptic('incoming');
        play('handoff');
        break;
      case 'handoffReminder':
        haptic('handoffOut');
        break;
      case 'yourTurnSoon':
        haptic('yourTurnSoon');
        break;
      case 'handoffConfirmed':
        haptic('handoffConfirmed');
        play('received');
        break;
      case 'playerJoined':
        haptic('join');
        play('join');
        break;
    }
    for (const l of listeners) l(cue);
  });

  socket.on('room:kicked', () => {
    useApp.getState().setSession(null);
    useApp.setState({ room: null });
    useApp.getState().notify("Tu as été exclu du salon par l'hôte.", 'error');
  });

  socket.on('error', (e: { code?: string; message?: string }) => {
    if (e?.code === 'INVALID_SESSION') useApp.getState().notify(e.message ?? 'Session fermée.', 'error');
  });

  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => void syncClock(3), 30_000);
  return socket;
}

export function send<E extends C2SEvent>(
  event: E,
  payload: Omit<C2SInput<E>, 'actionId'> & { actionId?: string },
  timeoutMs = 8000,
): Promise<Ack<any>> {
  const s = socket;
  if (!s || !s.connected) return Promise.resolve(OFFLINE);
  const body = { actionId: Crypto.randomUUID(), ...payload };
  return new Promise((resolve) => {
    s.timeout(timeoutMs).emit(event, body, (err: unknown, res: Ack) => {
      if (err) resolve({ ok: false, error: { code: 'INTERNAL', message: 'Le serveur ne répond pas.' } });
      else resolve(res);
    });
  });
}

/** Envoie une action et affiche l'erreur éventuelle. */
export async function act<E extends C2SEvent>(event: E, payload: Omit<C2SInput<E>, 'actionId'> & { actionId?: string }) {
  const r = await send(event, payload);
  if (!r.ok) {
    haptic('error');
    useApp.getState().notify(r.error.message, 'error');
  }
  return r;
}

async function syncClock(n: number) {
  const samples: ClockSample[] = [];
  for (let i = 0; i < n; i++) {
    const clientSend = Date.now();
    const r = await send('time:ping', { clientSendTs: clientSend }, 3000);
    if (r.ok) samples.push({ clientSend, serverTs: (r.data as { serverTs: number }).serverTs, clientRecv: Date.now() });
  }
  const res = computeClockOffset(samples);
  if (res) useApp.setState({ clockOffset: res.offset, rtt: res.rtt });
}

async function resumeIfNeeded() {
  const { session } = useApp.getState();
  if (!session) return;
  const r = await send('room:resume', { code: session.code, sessionToken: session.sessionToken });
  if (!r.ok) {
    if (['INVALID_SESSION', 'ROOM_NOT_FOUND', 'KICKED'].includes(r.error.code)) {
      useApp.getState().setSession(null);
      useApp.setState({ room: null, pendingAnswers: [] });
      useApp.getState().notify(r.error.code === 'KICKED' ? r.error.message : "La partie précédente n'existe plus.", 'error');
    }
    return;
  }
  await flushPending();
}

// ───────────────────────── salons ─────────────────────────

export async function createRoom(): Promise<Ack<JoinResult>> {
  const { profile } = useApp.getState();
  const r = await send('room:create', { nickname: profile.nickname, avatar: profile.avatar, deviceId: profile.deviceId });
  if (r.ok) startSession(r.data as JoinResult);
  return r;
}

export async function joinRoom(code: string): Promise<Ack<JoinResult>> {
  const { profile } = useApp.getState();
  const r = await send('room:join', { code, nickname: profile.nickname, avatar: profile.avatar, deviceId: profile.deviceId });
  if (r.ok) startSession(r.data as JoinResult);
  return r;
}

function startSession(d: JoinResult) {
  useApp.setState({ session: { code: d.code, playerId: d.playerId, sessionToken: d.sessionToken }, pendingAnswers: [] });
}

export async function leaveRoom() {
  await send('room:leave', {});
  useApp.getState().setSession(null);
  useApp.setState({ room: null, pendingAnswers: [] });
}

// ───────────────────────── réponses (Totem) ─────────────────────────

/** Enregistre une réponse localement (persistée) puis tente l'envoi. */
export function submitAnswer(a: Omit<PendingAnswer, 'actionId'>) {
  const pa: PendingAnswer = { ...a, actionId: Crypto.randomUUID() };
  useApp.setState((s) => ({ pendingAnswers: [...s.pendingAnswers, pa] }));
  void send('round:answer', pa).then((r) => {
    // Accepté, doublon ou définitivement refusé → retiré ; erreur réseau → reste en file.
    if (r.ok || r.error.code !== 'INTERNAL') removePending([pa.actionId]);
  });
}

function removePending(ids: string[]) {
  useApp.setState((s) => ({ pendingAnswers: s.pendingAnswers.filter((p) => !ids.includes(p.actionId)) }));
}

/** Rejoue les réponses jouées hors ligne. */
export async function flushPending() {
  const { pendingAnswers } = useApp.getState();
  if (!pendingAnswers.length) return;
  const byRound = new Map<string, PendingAnswer[]>();
  for (const p of pendingAnswers) byRound.set(p.roundId, [...(byRound.get(p.roundId) ?? []), p]);
  for (const [roundId, answers] of byRound) {
    const r = await send('round:flush', {
      roundId,
      answers: answers.map(({ actionId, cursor, result, clientTs }) => ({ actionId, cursor, result, clientTs })),
    });
    if (r.ok || r.error.code !== 'INTERNAL') removePending(answers.map((a) => a.actionId));
  }
}

/** Une fois que le serveur a enregistré une réponse, inutile de la garder. */
function prunePending(room: RoomPublic) {
  const { pendingAnswers } = useApp.getState();
  if (!pendingAnswers.length) return;
  const r = room.game?.currentRound;
  const keep = pendingAnswers.filter((p) => r && p.roundId === r.id && !r.closed && p.cursor >= r.cursor);
  if (keep.length !== pendingAnswers.length) useApp.setState({ pendingAnswers: keep });
}
