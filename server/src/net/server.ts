import { C2S, generateRoomCode, type Ack, type C2SEvent, type C2SPayload, type HapticCue, type JoinResult, type PlayerId } from '@fronto/shared';
import { randomBytes } from 'node:crypto';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { DEFAULT_TIMINGS, GameError, Room, type Actor, type RoomIO, type Timings } from '../game/Room.js';
import { WordBank } from '../words/index.js';

export const SERVER_VERSION = '1.0.0';

export interface ServerOptions {
  port?: number;
  timings?: Partial<Timings>;
  roomTtlMs?: number;
  corsOrigins?: string[] | '*';
  log?: (event: string, data?: Record<string, unknown>) => void;
  /** messages / seconde par socket */
  rateLimitPerSec?: number;
  joinLimitPerMin?: number;
}

interface SocketData {
  code?: string;
  playerId?: PlayerId;
  deviceId?: string;
  bucket: { tokens: number; last: number };
}

interface Session {
  code: string;
  playerId: PlayerId;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FSocket = Socket<any, any, any, SocketData>;

export interface FrontoServer {
  http: HttpServer;
  io: Server;
  rooms: Map<string, Room>;
  port: number;
  close(): Promise<void>;
}

export async function startServer(opts: ServerOptions = {}): Promise<FrontoServer> {
  const timings: Timings = { ...DEFAULT_TIMINGS, ...opts.timings };
  const log = opts.log ?? (() => {});
  const words = new WordBank();
  const rooms = new Map<string, Room>();
  const sessions = new Map<string, Session>(); // sessionToken → session
  const sockets = new Map<string, FSocket>(); // `${code}:${playerId}` → socket
  const actionCache = new Map<string, Map<string, Ack>>(); // playerId → actionId → ack
  const joinAttempts = new Map<string, number[]>();
  const rate = opts.rateLimitPerSec ?? 20;
  const joinLimit = opts.joinLimitPerMin ?? 10;
  const ttl = opts.roomTtlMs ?? 30 * 60_000;
  const startedAt = Date.now();

  const http = createHttpServer((req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/health')) {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ status: 'ok', uptime: Math.round((Date.now() - startedAt) / 1000), rooms: rooms.size, version: SERVER_VERSION }));
      return;
    }
    if (url.startsWith('/version')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ version: SERVER_VERSION, protocol: 1 }));
      return;
    }
    const m = /^\/join\/([A-Za-z0-9]{5})/.exec(url);
    if (m) {
      // Lien HTTPS de secours du QR code : redirige vers l'app.
      const code = m[1]!.toUpperCase();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        `<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:sans-serif;background:#0E0B1F;color:#fff;text-align:center;padding:40px">` +
          `<h1>FRONTO</h1><p>Code du salon</p><h2 style="font-size:48px;letter-spacing:8px">${code}</h2>` +
          `<p><a style="color:#FFB703" href="fronto://join/${code}">Ouvrir dans l'application</a></p></body>`,
      );
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  const io = new Server(http, {
    cors: { origin: opts.corsOrigins ?? '*' },
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 200_000,
  });

  const key = (code: string, playerId: string) => `${code}:${playerId}`;
  const pendingBroadcast = new Set<Room>();

  const broadcast = (room: Room) => {
    for (const p of room.players) {
      const s = sockets.get(key(room.code, p.id));
      if (s) s.emit('room:snapshot', { room: room.toPublic(p.deviceId), serverTime: Date.now() });
    }
  };

  const roomIO: RoomIO = {
    changed(room) {
      // Regroupe plusieurs mutations d'un même tick en un seul envoi.
      if (pendingBroadcast.has(room)) return;
      pendingBroadcast.add(room);
      queueMicrotask(() => {
        pendingBroadcast.delete(room);
        if (rooms.get(room.code) === room) broadcast(room);
      });
    },
    haptic(room, playerId, cue: HapticCue) {
      sockets.get(key(room.code, playerId))?.emit('fx:haptic', { cue });
    },
    kicked(room, playerId) {
      const s = sockets.get(key(room.code, playerId));
      if (s) {
        s.emit('room:kicked', { code: room.code });
        sockets.delete(key(room.code, playerId));
        s.data.code = undefined;
        s.data.playerId = undefined;
      }
      for (const [tok, sess] of sessions) if (sess.code === room.code && sess.playerId === playerId) sessions.delete(tok);
    },
    isConnected(room, playerId) {
      return sockets.has(key(room.code, playerId));
    },
    log,
  };

  const newRoomCode = () => {
    for (let i = 0; i < 1000; i++) {
      const c = generateRoomCode();
      if (!rooms.has(c)) return c;
    }
    throw new GameError('INTERNAL', 'Impossible de générer un code.');
  };

  const attach = (socket: FSocket, room: Room, playerId: PlayerId) => {
    const k = key(room.code, playerId);
    const prev = sockets.get(k);
    if (prev && prev.id !== socket.id) {
      // Dernière connexion gagnante (même appareil reconnecté, ou double instance).
      prev.data.code = undefined;
      prev.data.playerId = undefined;
      prev.emit('error', { code: 'INVALID_SESSION', message: 'Session ouverte sur une autre instance.' });
      prev.disconnect(true);
    }
    // Un socket ne suit qu'un seul salon.
    if (socket.data.code && socket.data.playerId && (socket.data.code !== room.code || socket.data.playerId !== playerId)) {
      const old = rooms.get(socket.data.code);
      sockets.delete(key(socket.data.code, socket.data.playerId));
      old?.onDisconnect(socket.data.playerId);
    }
    sockets.set(k, socket);
    socket.data.code = room.code;
    socket.data.playerId = playerId;
    socket.data.deviceId = room.player(playerId)?.deviceId;
    room.onConnect(playerId);
  };

  const newSession = (code: string, playerId: string) => {
    const tok = randomBytes(24).toString('base64url');
    sessions.set(tok, { code, playerId });
    return tok;
  };

  const ctx = (socket: FSocket): { room: Room; actor: Actor } => {
    const { code, playerId, deviceId } = socket.data;
    const room = code ? rooms.get(code) : undefined;
    if (!room || !playerId || !deviceId || !room.player(playerId)) throw new GameError('NOT_IN_ROOM', "Tu n'es dans aucun salon.");
    return { room, actor: { playerId, deviceId } };
  };

  const allowRate = (socket: FSocket) => {
    const b = socket.data.bucket;
    const now = Date.now();
    b.tokens = Math.min(rate, b.tokens + ((now - b.last) / 1000) * rate);
    b.last = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  };

  const allowJoin = (ip: string) => {
    const now = Date.now();
    const arr = (joinAttempts.get(ip) ?? []).filter((t) => now - t < 60_000);
    arr.push(now);
    joinAttempts.set(ip, arr);
    return arr.length <= joinLimit;
  };

  io.on('connection', (raw) => {
    const socket = raw as unknown as FSocket;
    socket.data.bucket = { tokens: rate, last: Date.now() };
    const ip = (socket.handshake.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ?? socket.handshake.address;

    function on<E extends C2SEvent>(event: E, handler: (p: C2SPayload<E>) => unknown) {
      socket.on(event as string, (payload: unknown, cb?: (r: Ack) => void) => {
        const reply = typeof cb === 'function' ? cb : () => {};
        if (!allowRate(socket)) return reply({ ok: false, error: { code: 'RATE_LIMITED', message: 'Trop de messages, ralentis un peu.' } });
        const parsed = C2S[event].safeParse(payload ?? {});
        if (!parsed.success) {
          return reply({ ok: false, error: { code: 'INVALID_PAYLOAD', message: parsed.error.issues.map((i) => i.message).join('; ') } });
        }
        const data = parsed.data as C2SPayload<E> & { actionId?: string };
        const pid = socket.data.playerId;
        const cacheKey = pid ?? socket.id;
        if (data.actionId) {
          const cached = actionCache.get(cacheKey)?.get(data.actionId);
          if (cached) return reply(cached);
        }
        let res: Ack;
        try {
          res = { ok: true, data: (handler(data) ?? null) as unknown };
        } catch (e) {
          if (e instanceof GameError) res = { ok: false, error: { code: e.code, message: e.message } };
          else {
            log('handler_error', { event, err: String(e) });
            res = { ok: false, error: { code: 'INTERNAL', message: 'Erreur interne du serveur.' } };
          }
        }
        if (data.actionId) {
          const k = socket.data.playerId ?? cacheKey;
          let m = actionCache.get(k);
          if (!m) actionCache.set(k, (m = new Map()));
          m.set(data.actionId, res);
          if (m.size > 200) m.delete(m.keys().next().value!);
        }
        reply(res);
      });
    }

    on('time:ping', () => ({ serverTs: Date.now() }));

    on('room:create', (p): JoinResult => {
      if (!allowJoin(ip)) throw new GameError('RATE_LIMITED', 'Trop de tentatives, réessaie dans une minute.');
      const code = newRoomCode();
      const room = new Room(code, roomIO, words, timings);
      rooms.set(code, room);
      const player = room.addPlayer(p.nickname, p.avatar, p.deviceId);
      attach(socket, room, player.id);
      log('room_created', { code });
      return { code, playerId: player.id, sessionToken: newSession(code, player.id) };
    });

    on('room:join', (p): JoinResult => {
      if (!allowJoin(ip)) throw new GameError('RATE_LIMITED', 'Trop de tentatives, réessaie dans une minute.');
      const room = rooms.get(p.code);
      if (!room || room.status === 'CLOSED') throw new GameError('ROOM_NOT_FOUND', `Le salon ${p.code} n'existe pas.`);
      const player = room.addPlayer(p.nickname, p.avatar, p.deviceId);
      attach(socket, room, player.id);
      return { code: room.code, playerId: player.id, sessionToken: newSession(room.code, player.id) };
    });

    on('room:resume', (p) => {
      const sess = sessions.get(p.sessionToken);
      if (!sess || sess.code !== p.code) throw new GameError('INVALID_SESSION', 'Session expirée.');
      const room = rooms.get(sess.code);
      const player = room?.player(sess.playerId);
      if (!room || !player) {
        sessions.delete(p.sessionToken);
        throw new GameError('ROOM_NOT_FOUND', "Ce salon n'existe plus.");
      }
      if (player.presence === 'KICKED') throw new GameError('KICKED', 'Tu as été exclu de ce salon.');
      attach(socket, room, player.id);
      socket.emit('room:snapshot', { room: room.toPublic(player.deviceId), serverTime: Date.now() });
      return { code: room.code, playerId: player.id };
    });

    on('room:requestSnapshot', () => {
      const { room, actor } = ctx(socket);
      socket.emit('room:snapshot', { room: room.toPublic(actor.deviceId), serverTime: Date.now() });
    });

    on('room:leave', () => {
      const { room, actor } = ctx(socket);
      sockets.delete(key(room.code, actor.playerId));
      for (const [tok, s] of sessions) if (s.code === room.code && s.playerId === actor.playerId) sessions.delete(tok);
      socket.data.code = undefined;
      socket.data.playerId = undefined;
      room.leave(actor);
    });

    const withRoom = <E extends C2SEvent>(event: E, fn: (room: Room, actor: Actor, p: C2SPayload<E>) => unknown) =>
      on(event, (p) => {
        const { room, actor } = ctx(socket);
        return fn(room, actor, p);
      });

    withRoom('room:kick', (r, a, p) => r.kick(a, p.playerId));
    withRoom('settings:update', (r, a, p) => r.updateSettings(a, p.patch));
    withRoom('room:toSeating', (r, a) => r.toSeating(a));
    withRoom('room:backToLobby', (r, a) => r.backToLobby(a));
    withRoom('seating:set', (r, a, p) => r.setSeating(a, p.order, p.direction));
    withRoom('seating:declareLeft', (r, a, p) => r.declareLeft(a, p.leftPlayerId));
    withRoom('seating:applyDeclarations', (r, a) => r.applyDeclarations(a));
    withRoom('seating:confirm', (r, a) => r.confirmSeating(a));
    withRoom('calibration:done', (r, a, p) => r.calibrationDone(a, p.profile));
    withRoom('game:start', (r, a) => r.startGame(a));
    withRoom('turn:ready', (r, a, p) => r.turnReady(a, p.roundId));
    withRoom('round:answer', (r, a, p) => r.answer(a, p.roundId, p.cursor, p.result, p.clientTs));
    withRoom('round:flush', (r, a, p) => r.flush(a, p.roundId, p.answers));
    withRoom('round:contest', (r, a, p) => r.contest(a, p.roundId, p.cursor));
    withRoom('round:resolveContest', (r, a, p) => r.resolveContest(a, p.roundId, p.cursor, p.resolution));
    withRoom('summary:continue', (r, a) => r.summaryContinue(a));
    withRoom('handoff:confirm', (r, a, p) => r.confirmHandoff(a, p.toPlayerId, p.source));
    withRoom('handoff:reject', (r, a) => r.rejectHandoff(a));
    withRoom('handoff:skip', (r, a) => r.hostSkipHandoff(a));
    withRoom('handoff:force', (r, a) => r.hostForceHandoff(a));
    withRoom('totem:transfer', (r, a, p) => r.transferTotem(a, p.deviceId));
    withRoom('game:pause', (r, a) => r.hostPause(a));
    withRoom('game:resume', (r, a) => r.hostResume(a));
    withRoom('game:abort', (r, a) => r.abort(a));
    withRoom('game:rematch', (r, a) => r.rematch(a));

    socket.on('disconnect', () => {
      const { code, playerId } = socket.data;
      if (!code || !playerId) return;
      if (sockets.get(key(code, playerId))?.id !== socket.id) return;
      sockets.delete(key(code, playerId));
      rooms.get(code)?.onDisconnect(playerId);
    });
  });

  const janitor = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.isEmpty() || now - room.lastActivityAt > ttl) {
        room.status = 'CLOSED';
        room.dispose();
        rooms.delete(code);
        for (const [tok, s] of sessions) if (s.code === code) sessions.delete(tok);
        log('room_closed', { code });
      }
    }
    for (const [ip, arr] of joinAttempts) if (!arr.some((t) => now - t < 60_000)) joinAttempts.delete(ip);
  }, 30_000);
  janitor.unref();

  const port = await new Promise<number>((resolve) => {
    http.listen(opts.port ?? 0, () => {
      const addr = http.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });

  return {
    http,
    io,
    rooms,
    port,
    async close() {
      clearInterval(janitor);
      for (const r of rooms.values()) r.dispose();
      await new Promise<void>((res) => io.close(() => res()));
    },
  };
}
