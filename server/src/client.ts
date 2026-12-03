/** Client Socket.IO minimal (tests d'intégration + bots). */
import type { Ack, C2SEvent, C2SInput, HapticCue, RoomPublic } from '@fronto/shared';
import { randomUUID } from 'node:crypto';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { io, type Socket } from 'socket.io-client';

export class GameClient {
  readonly socket: Socket;
  room: RoomPublic | null = null;
  playerId = '';
  sessionToken = '';
  code = '';
  haptics: HapticCue[] = [];
  kicked = false;
  private waiters: { pred: (r: RoomPublic) => boolean; resolve: (r: RoomPublic) => void }[] = [];

  constructor(
    readonly url: string,
    readonly deviceId: string = randomUUID(),
  ) {
    // FRONTO_TRANSPORTS=polling : utile derrière un proxy qui ne relaie pas les WebSockets.
    const transports = (process.env.FRONTO_TRANSPORTS ?? 'websocket').split(',') as ('websocket' | 'polling')[];
    // Derrière un proxy HTTPS (CI, réseau d'entreprise) : agent explicite, socket.io-client ne lit pas HTTPS_PROXY.
    const proxy = url.startsWith('https:') ? process.env.HTTPS_PROXY ?? process.env.https_proxy : undefined;
    const agent = proxy ? new HttpsProxyAgent(proxy) : undefined;
    this.socket = io(url, { transports, reconnection: false, forceNew: true, ...(agent ? { agent: agent as never } : {}) });
    this.socket.on('room:snapshot', ({ room }: { room: RoomPublic }) => {
      if (this.room && room.stateVersion < this.room.stateVersion && room.code === this.room.code) return;
      this.room = room;
      this.waiters = this.waiters.filter((w) => {
        if (w.pred(room)) {
          w.resolve(room);
          return false;
        }
        return true;
      });
    });
    this.socket.on('fx:haptic', ({ cue }: { cue: HapticCue }) => this.haptics.push(cue));
    this.socket.on('room:kicked', () => (this.kicked = true));
  }

  connected() {
    return new Promise<void>((res, rej) => {
      if (this.socket.connected) return res();
      this.socket.once('connect', () => res());
      this.socket.once('connect_error', rej);
    });
  }

  send<E extends C2SEvent>(event: E, payload: Omit<C2SInput<E>, 'actionId'> & { actionId?: string }): Promise<Ack<any>> {
    const body = { actionId: randomUUID(), ...payload };
    return new Promise((res) => this.socket.emit(event, body, (r: Ack) => res(r)));
  }

  async must<E extends C2SEvent>(event: E, payload: Omit<C2SInput<E>, 'actionId'> & { actionId?: string }): Promise<any> {
    const r = await this.send(event, payload);
    if (!r.ok) throw new Error(`${event} failed: ${r.error.code} ${r.error.message}`);
    return r.data;
  }

  async create(nickname: string, avatar = '🦊') {
    const d = await this.must('room:create', { nickname, avatar, deviceId: this.deviceId });
    Object.assign(this, { code: d.code, playerId: d.playerId, sessionToken: d.sessionToken });
    return d;
  }

  async join(code: string, nickname: string, avatar = '🐼') {
    const d = await this.must('room:join', { code, nickname, avatar, deviceId: this.deviceId });
    Object.assign(this, { code: d.code, playerId: d.playerId, sessionToken: d.sessionToken });
    return d;
  }

  waitFor(pred: (r: RoomPublic) => boolean, timeoutMs = 5000, label = 'condition'): Promise<RoomPublic> {
    if (this.room && pred(this.room)) return Promise.resolve(this.room);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error(`timeout waiting for ${label} (phase=${this.room?.game?.phase} status=${this.room?.status})`));
      }, timeoutMs);
    });
  }

  close() {
    this.socket.disconnect();
  }
}
