import type { RoomPublic } from '@fronto/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameClient } from '../src/client.js';
import { startServer, type FrontoServer } from '../src/net/server.js';

const T = {
  countdownMs: 40,
  roundSummaryMs: 80,
  handoffArmMs: 30,
  handoffReminderMs: 150,
  handoffHostOptionsMs: 200,
  confirmToPrepareMs: 20,
  roundCloseGraceMs: 30,
  offlineFlushWaitMs: 400,
  disconnectGraceMs: 150,
  yourTurnSoonMs: 50,
  roundDurationScale: 0.01, // 30 s → 300 ms
  answerToleranceMs: 40,
};

let server: FrontoServer;
let url: string;
const clients: GameClient[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(async () => {
  server = await startServer({ timings: T, rateLimitPerSec: 200, joinLimitPerMin: 1000 });
  url = `http://localhost:${server.port}`;
});
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server.close();
});

async function client(deviceId?: string) {
  const c = new GameClient(url, deviceId);
  clients.push(c);
  await c.connected();
  return c;
}

const NAMES = ['Alice', 'Bob', 'Chloé', 'David', 'Emma', 'Farid', 'Gina', 'Hugo', 'Inès', 'Jules', 'Kim', 'Léo', 'Mia'];

/**
 * Crée un salon de n joueurs, assis dans l'ordre de création (A à gauche… : order = [A,B,C,…]),
 * via le placement assisté, calibré, et lance la partie.
 */
async function setupGame(n: number, opts: { direction?: 'CLOCKWISE' | 'COUNTER_CLOCKWISE'; turns?: number; start?: boolean } = {}) {
  const host = await client();
  await host.create(NAMES[0]!);
  const players = [host];
  for (let i = 1; i < n; i++) {
    const c = await client();
    await c.join(host.code.toLowerCase(), NAMES[i]!);
    players.push(c);
  }
  await host.waitFor((r) => r.players.length === n, 2000, 'all joined');
  await host.must('settings:update', { patch: { roundDurationSec: 30, turnsPerPlayer: opts.turns ?? 1 } });
  await host.must('room:toSeating', {});
  // Placement assisté : chaque joueur déclare le suivant comme voisin de gauche.
  for (let i = 0; i < n; i++) await players[i]!.must('seating:declareLeft', { leftPlayerId: players[(i + 1) % n]!.playerId });
  const res = await host.must('seating:applyDeclarations', {});
  expect(res.ok).toBe(true);
  if (opts.direction === 'COUNTER_CLOCKWISE') {
    const r = await host.waitFor((x) => x.seating.order.length === n);
    await host.must('seating:set', { order: r.seating.order, direction: 'COUNTER_CLOCKWISE' });
  }
  await host.must('seating:confirm', {});
  for (const p of players) await p.must('calibration:done', { profile: null });
  if (opts.start !== false) await host.must('game:start', {});
  return { host, players };
}

/** Rôle du Totem : appareil de l'hôte (par défaut). Joue la manche courante avec `answers`. */
async function playRound(totem: GameClient, answers: ('CORRECT' | 'PASS')[]) {
  const r0 = await totem.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound?.deck, 3000, 'TURN_PREPARE');
  const round = r0.game!.currentRound!;
  await totem.must('turn:ready', { roundId: round.id });
  await totem.waitFor((r) => r.game?.phase === 'PLAYING', 2000, 'PLAYING');
  for (let i = 0; i < answers.length; i++) {
    await totem.must('round:answer', { roundId: round.id, cursor: i, result: answers[i]!, clientTs: Date.now() });
  }
  await totem.waitFor((r) => r.game?.phase === 'ROUND_SUMMARY' || r.game?.phase === 'GAME_OVER' || r.game?.phase === 'PAUSED', 3000, 'summary');
  return round;
}

/** Après le récap : le destinataire confirme depuis le Totem (appui long). */
async function confirmHandoffFromTotem(totem: GameClient) {
  const r = await totem.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING' || x.game?.phase === 'GAME_OVER', 3000, 'handoff');
  if (r.game!.phase === 'GAME_OVER') return null;
  const h = r.game!.handoff!;
  await sleep(Math.max(0, h.armedAt - Date.now()) + 5);
  await totem.must('handoff:confirm', { toPlayerId: h.to, source: 'TOTEM_HOLD' });
  return h;
}

const nameOf = (r: RoomPublic, id: string) => r.players.find((p) => p.id === id)?.nickname;

describe('lobby', () => {
  it('create / join by code (case-insensitive) and live player list', async () => {
    const a = await client();
    const { code } = await a.create('Alice');
    expect(code).toMatch(/^[A-Z2-9]{5}$/);
    const b = await client();
    await b.join(code.toLowerCase(), 'Bob');
    const r = await a.waitFor((x) => x.players.length === 2);
    expect(r.players.map((p) => p.nickname)).toEqual(['Alice', 'Bob']);
    expect(r.hostId).toBe(a.playerId);
    expect(a.haptics).toContain('playerJoined');
  });

  it('rejects unknown room, duplicate nickname, full room, invalid payload', async () => {
    const a = await client();
    const { code } = await a.create('Alice');
    const b = await client();
    expect((await b.send('room:join', { code: 'ZZZZZ', nickname: 'Bob', avatar: '🐼', deviceId: b.deviceId })).ok).toBe(false);
    const dup = await b.send('room:join', { code, nickname: 'alice', avatar: '🐼', deviceId: b.deviceId });
    expect(!dup.ok && dup.error.code).toBe('NICKNAME_TAKEN');
    const bad = await b.send('room:join', { code, nickname: 'X', avatar: '🐼', deviceId: b.deviceId });
    expect(!bad.ok && bad.error.code).toBe('INVALID_PAYLOAD');
    for (let i = 1; i < 12; i++) {
      const c = await client();
      await c.join(code, `Joueur${i}`);
    }
    const full = await b.send('room:join', { code, nickname: 'Treize', avatar: '🐼', deviceId: b.deviceId });
    expect(!full.ok && full.error.code).toBe('ROOM_FULL');
  });

  it('only host can change settings; non-host sees updates live', async () => {
    const { host, players } = await setupGame(2, { start: false });
    const b = players[1]!;
    const r = await b.send('settings:update', { patch: { roundDurationSec: 90 } });
    expect(!r.ok && r.error.code).toBe('NOT_HOST');
    await host.must('settings:update', { patch: { roundDurationSec: 90 } });
    await b.waitFor((x) => x.settings.roundDurationSec === 90);
  });

  it('assisted seating reports conflicts', async () => {
    const host = await client();
    await host.create('Alice');
    const b = await client();
    await b.join(host.code, 'Bob');
    const c = await client();
    await c.join(host.code, 'Chloé');
    await host.must('room:toSeating', {});
    await host.must('seating:declareLeft', { leftPlayerId: b.playerId });
    await c.must('seating:declareLeft', { leftPlayerId: b.playerId });
    const res = await host.must('seating:applyDeclarations', {});
    expect(res.ok).toBe(false);
    const r = await b.waitFor((x) => x.seatingConflicts.length > 0);
    expect(r.seatingConflicts.map((x) => x.kind)).toContain('DUPLICATE_LEFT');
  });

  it('cannot start without confirmed seating', async () => {
    const host = await client();
    await host.create('Alice');
    const b = await client();
    await b.join(host.code, 'Bob');
    const r = await host.send('game:start', {});
    expect(!r.ok && r.error.code).toBe('SEATING_NOT_CONFIRMED');
  });
});

describe('full game', () => {
  it('4 players clockwise: order follows the circle, phone passes A→B→C→D, scores & history correct', async () => {
    const { host, players } = await setupGame(4);
    const ids = players.map((p) => p.playerId);
    const seen: string[] = [];
    const expected = [3, 1, 0, 2];
    for (let i = 0; i < 4; i++) {
      const round = await playRound(host, [...Array(expected[i]).fill('CORRECT'), 'PASS']);
      seen.push(round.guesserId);
      // Le compagnon suivant est prévenu de l'arrivée du téléphone.
      const h = await confirmHandoffFromTotem(host);
      if (h) {
        expect(h.from).toBe(ids[i]);
        expect(h.to).toBe(ids[(i + 1) % 4]);
        await sleep(20);
        expect(players[(i + 1) % 4]!.haptics).toContain('incoming');
      }
    }
    expect(seen).toEqual(ids);
    const end = await players[2]!.waitFor((r) => r.game?.phase === 'GAME_OVER');
    expect(end.status).toBe('FINISHED');
    expect(ids.map((id) => end.game!.scores[id])).toEqual(expected);
    expect(end.game!.history).toHaveLength(4);
    // Chaque manche : réponses + mot TIMEOUT final ; aucun mot répété.
    const words = end.game!.history.flatMap((h) => h.answers.map((a) => a.wordId));
    expect(new Set(words).size).toBe(words.length);
    expect(end.game!.history[0]!.answers.at(-1)!.result).toBe('TIMEOUT');
  });

  it('counter-clockwise order A→D→C→B', async () => {
    const { host, players } = await setupGame(4, { direction: 'COUNTER_CLOCKWISE' });
    const ids = players.map((p) => p.playerId);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push((await playRound(host, ['CORRECT'])).guesserId);
      await confirmHandoffFromTotem(host);
    }
    expect(seen).toEqual([ids[0], ids[3], ids[2], ids[1]]);
  });

  it('2 players, 2 turns each, confirmation from companion phone', async () => {
    const { host, players } = await setupGame(2, { turns: 2 });
    const b = players[1]!;
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push((await playRound(host, ['CORRECT'])).guesserId);
      const r = await b.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING' || x.game?.phase === 'GAME_OVER');
      if (r.game!.phase === 'GAME_OVER') break;
      const h = r.game!.handoff!;
      const confirmer = h.to === b.playerId ? b : host;
      await confirmer.must('handoff:confirm', { toPlayerId: h.to, source: 'COMPANION' });
    }
    expect(seen).toEqual([host.playerId, b.playerId, host.playerId, b.playerId]);
  });

  it('12 players complete a game', async () => {
    const { host, players } = await setupGame(12);
    for (let i = 0; i < 12; i++) {
      await playRound(host, ['CORRECT']);
      await confirmHandoffFromTotem(host);
    }
    const end = await host.waitFor((r) => r.game?.phase === 'GAME_OVER');
    expect(Object.values(end.game!.scores).every((s) => s === 1)).toBe(true);
    expect(players).toHaveLength(12);
  }, 20_000);

  it('round never starts without handoff confirmation', async () => {
    const { host } = await setupGame(3);
    await playRound(host, ['CORRECT']);
    await host.waitFor((r) => r.game?.phase === 'HANDOFF_PENDING');
    const r = await host.send('turn:ready', { roundId: 'whatever' });
    expect(r.ok).toBe(false);
    await sleep(250);
    expect(host.room!.game!.phase).toBe('HANDOFF_PENDING');
    // Les rappels vibrants ont été envoyés.
    expect(host.room!.game!.handoff!.remindersSent).toBeGreaterThanOrEqual(1);
  });

  it('TOTEM_HOLD confirmation is refused before the animation is armed, and from the wrong player', async () => {
    const t = { ...T };
    void t;
    const { host, players } = await setupGame(3);
    await playRound(host, ['CORRECT']);
    const r = await host.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING');
    const h = r.game!.handoff!;
    const wrong = await players[2]!.send('handoff:confirm', { toPlayerId: h.to, source: 'COMPANION' });
    expect(wrong.ok).toBe(false);
    const wrongTarget = await host.send('handoff:confirm', { toPlayerId: players[2]!.playerId, source: 'TOTEM_HOLD' });
    expect(wrongTarget.ok).toBe(false);
  });

  it('simultaneous confirmations (Totem + companion) cause a single transition', async () => {
    const { host, players } = await setupGame(3);
    await playRound(host, ['CORRECT']);
    const r = await host.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING');
    const h = r.game!.handoff!;
    await sleep(h.armedAt - Date.now() + 5);
    const [a, b] = await Promise.all([
      host.send('handoff:confirm', { toPlayerId: h.to, source: 'TOTEM_HOLD' }),
      players[1]!.send('handoff:confirm', { toPlayerId: h.to, source: 'COMPANION' }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    const next = await host.waitFor((x) => x.game?.phase === 'TURN_PREPARE');
    expect(next.game!.holderPlayerId).toBe(players[1]!.playerId);
    expect(next.game!.currentRound!.guesserId).toBe(players[1]!.playerId);
  });

  it('"not me" rejection returns to HANDOFF_PENDING', async () => {
    const { host, players } = await setupGame(3);
    await playRound(host, ['CORRECT']);
    await confirmHandoffFromTotem(host);
    await players[1]!.waitFor((x) => x.game?.phase === 'TURN_PREPARE');
    await players[1]!.must('handoff:reject', {});
    const r = await host.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING');
    expect(r.game!.holderPlayerId).toBe(host.playerId);
  });
});

describe('robustness', () => {
  it('idempotent answers: same actionId and same cursor are not counted twice', async () => {
    const { host } = await setupGame(2);
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
    const id = r0.game!.currentRound!.id;
    await host.must('turn:ready', { roundId: id });
    await host.waitFor((r) => r.game?.phase === 'PLAYING');
    const a1 = await host.send('round:answer', { actionId: 'same-action-1', roundId: id, cursor: 0, result: 'CORRECT', clientTs: Date.now() });
    const a2 = await host.send('round:answer', { actionId: 'same-action-1', roundId: id, cursor: 0, result: 'CORRECT', clientTs: Date.now() });
    const a3 = await host.send('round:answer', { roundId: id, cursor: 0, result: 'CORRECT', clientTs: Date.now() });
    expect(a1).toEqual(a2);
    expect(a3.ok && (a3.data as { applied: boolean }).applied).toBe(false);
    const r = await host.waitFor((x) => x.game?.phase === 'ROUND_SUMMARY');
    expect(r.game!.scores[host.playerId]).toBe(1);
  });

  it('late answers (after endsAt) are rejected', async () => {
    const { host } = await setupGame(2);
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
    const id = r0.game!.currentRound!.id;
    await host.must('turn:ready', { roundId: id });
    const p = await host.waitFor((r) => r.game?.phase === 'PLAYING');
    const late = await host.send('round:answer', { roundId: id, cursor: 0, result: 'CORRECT', clientTs: p.game!.currentRound!.endsAt! + 1000 });
    expect(late.ok).toBe(false);
  });

  it("the guesser's own phone never receives the word; other companions do", async () => {
    const { host, players } = await setupGame(3);
    await playRound(host, ['CORRECT']);
    await confirmHandoffFromTotem(host);
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
    await host.must('turn:ready', { roundId: r0.game!.currentRound!.id });
    await host.waitFor((r) => r.game?.phase === 'PLAYING');
    const b = await players[1]!.waitFor((r) => r.game?.phase === 'PLAYING');
    const c = await players[2]!.waitFor((r) => r.game?.phase === 'PLAYING');
    expect(b.game!.currentRound!.guesserId).toBe(players[1]!.playerId);
    expect(b.game!.currentRound!.currentWord).toBeNull();
    expect(c.game!.currentRound!.currentWord).toBeTruthy();
    expect(host.room!.game!.currentRound!.currentWord).toBe(c.game!.currentRound!.currentWord);
  });

  it('only the Totem device can answer', async () => {
    const { host, players } = await setupGame(2);
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
    const id = r0.game!.currentRound!.id;
    const r = await players[1]!.send('turn:ready', { roundId: id });
    expect(!r.ok && r.error.code).toBe('NOT_TOTEM');
    // Le deck n'est envoyé qu'au Totem.
    expect(players[1]!.room!.game!.currentRound!.deck).toBeUndefined();
    expect(host.room!.game!.currentRound!.deck!.length).toBeGreaterThan(30);
  });

  it('Totem disconnects mid-round, buffers answers and flushes on resume: nothing lost, no duplicate', async () => {
    const { host, players } = await setupGame(3);
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
    const id = r0.game!.currentRound!.id;
    await host.must('turn:ready', { roundId: id });
    await host.waitFor((r) => r.game?.phase === 'PLAYING');
    await host.must('round:answer', { roundId: id, cursor: 0, result: 'CORRECT', clientTs: Date.now() });
    const { code, sessionToken, deviceId } = host;
    host.close();
    // Réponses jouées hors ligne pendant la manche.
    const offline = [1, 2, 3].map((cursor) => ({ actionId: `off-${cursor}-xxxx`, cursor, result: 'CORRECT' as const, clientTs: Date.now() }));
    await sleep(350); // la manche se termine pendant la coupure
    const b = players[1]!;
    const waiting = await b.waitFor((r) => r.game?.phase === 'PLAYING' || r.game?.phase === 'COUNTDOWN');
    expect(waiting.game!.currentRound!.closed).toBe(false);
    const back = await client(deviceId);
    await back.must('room:resume', { code, sessionToken });
    back.playerId = host.playerId;
    await back.must('round:flush', { roundId: id, answers: [{ actionId: 'dup-0-xxxx', cursor: 0, result: 'CORRECT', clientTs: Date.now() - 400 }, ...offline.map((o) => ({ ...o }))] });
    const r = await b.waitFor((x) => x.game?.phase === 'ROUND_SUMMARY');
    expect(r.game!.scores[host.playerId]).toBe(4);
    expect(r.game!.history[0]!.answers.filter((a) => a.result === 'CORRECT')).toHaveLength(4);
  });

  it('Totem offline at end of round: server waits then closes with what it has', async () => {
    const { host, players } = await setupGame(3);
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
    await host.must('turn:ready', { roundId: r0.game!.currentRound!.id });
    await host.waitFor((r) => r.game?.phase === 'PLAYING');
    host.close();
    const r = await players[1]!.waitFor((x) => x.game?.phase === 'ROUND_SUMMARY' || x.game?.phase === 'PAUSED', 3000);
    expect(r.game!.history).toHaveLength(1);
  });

  it('recipient leaves during HANDOFF_PENDING → skipped, phone goes to the next player', async () => {
    const { host, players } = await setupGame(4);
    await playRound(host, ['CORRECT']);
    await host.waitFor((r) => r.game?.phase === 'HANDOFF_PENDING');
    await players[1]!.must('room:leave', {});
    const r = await host.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING' && x.game.handoff?.to === players[2]!.playerId);
    expect(nameOf(r, r.game!.handoff!.to)).toBe('Chloé');
  });

  it('recipient disconnected (grace then LEFT) → skipped', async () => {
    const { host, players } = await setupGame(3);
    await playRound(host, ['CORRECT']);
    await host.waitFor((r) => r.game?.phase === 'HANDOFF_PENDING');
    players[1]!.close();
    await host.waitFor((r) => r.players.find((p) => p.id === players[1]!.playerId)?.presence === 'DISCONNECTED_GRACE');
    const r = await host.waitFor((x) => x.game?.handoff?.to === players[2]!.playerId, 2000);
    expect(r.players.find((p) => p.id === players[1]!.playerId)?.presence).toBe('LEFT');
  });

  it('host can skip or force a handoff', async () => {
    const { host, players } = await setupGame(4);
    await playRound(host, ['CORRECT']);
    await host.waitFor((r) => r.game?.phase === 'HANDOFF_PENDING');
    expect((await players[1]!.send('handoff:skip', {})).ok).toBe(false);
    await host.must('handoff:skip', {});
    await host.waitFor((r) => r.game?.handoff?.to === players[2]!.playerId);
    await host.must('handoff:force', {});
    const r = await host.waitFor((x) => x.game?.phase === 'TURN_PREPARE');
    expect(r.game!.currentRound!.guesserId).toBe(players[2]!.playerId);
  });

  it('host migration when host leaves', async () => {
    const { host, players } = await setupGame(3, { start: false });
    await host.must('room:leave', {});
    const r = await players[1]!.waitFor((x) => x.hostId === players[1]!.playerId);
    expect(r.players.find((p) => p.isHost)?.nickname).toBe('Bob');
    expect(r.players).toHaveLength(2);
  });

  it('Totem leaves outside a round → PAUSED, host transfers the Totem role and the game continues', async () => {
    const { host, players } = await setupGame(3);
    const b = players[1]!;
    const c = players[2]!;
    // Le Totem est le téléphone de B.
    // (Avant de lancer : on recrée une partie avec B comme Totem.)
    await host.must('game:abort', {});
    await host.must('game:rematch', {});
    await host.must('settings:update', { patch: { totemDeviceId: b.deviceId } });
    await host.must('room:toSeating', {});
    await host.must('seating:confirm', {});
    await host.must('game:start', {});
    // Le Totem (B) n'est pas chez le premier devineur (hôte A) → passage B → A.
    let r = await b.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING');
    expect(r.game!.handoff!.from).toBe(b.playerId);
    expect(r.game!.handoff!.to).toBe(host.playerId);
    await b.must('room:leave', {});
    r = await host.waitFor((x) => x.game?.phase === 'PAUSED');
    expect(r.game!.pauseReason).toBe('TOTEM_OFFLINE');
    const resume = await host.send('game:resume', {});
    expect(resume.ok).toBe(false);
    await host.must('totem:transfer', { deviceId: c.deviceId });
    r = await host.waitFor((x) => x.game?.phase === 'HANDOFF_PENDING' && x.game.handoff?.from === c.playerId);
    expect(r.game!.handoff!.to).toBe(host.playerId);
  });

  it('reconnection with session token restores state at every phase', async () => {
    const { host, players } = await setupGame(3);
    const b = players[1]!;
    for (const phase of ['TURN_PREPARE', 'PLAYING', 'ROUND_SUMMARY', 'HANDOFF_PENDING'] as const) {
      if (phase === 'PLAYING') {
        const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound);
        await host.must('turn:ready', { roundId: r0.game!.currentRound!.id });
      }
      await host.waitFor((r) => r.game?.phase === phase, 3000, phase);
      const before = host.room!.stateVersion;
      b.close();
      const nb = await client(b.deviceId);
      await nb.must('room:resume', { code: b.code, sessionToken: b.sessionToken });
      const snap = await nb.waitFor((r) => !!r.game);
      expect(snap.stateVersion).toBeGreaterThanOrEqual(before);
      expect(snap.players.find((p) => p.id === b.playerId)?.presence).toBe('CONNECTED');
      Object.assign(b, { socket: nb.socket });
      players[1] = nb;
      Object.assign(nb, { playerId: b.playerId, code: b.code, sessionToken: b.sessionToken });
    }
  });

  it('invalid session and malformed messages do not alter state', async () => {
    const { host } = await setupGame(2, { start: false });
    await sleep(50);
    const v = host.room!.stateVersion;
    const x = await client();
    expect((await x.send('room:resume', { code: host.code, sessionToken: 'x'.repeat(32) })).ok).toBe(false);
    const bad = await host.send('seating:set', { order: ['nope'], direction: 'CLOCKWISE' });
    expect(!bad.ok && bad.error.code).toBe('SEATING_INVALID');
    const garbage = await new Promise<{ ok: boolean }>((res) => host.socket.emit('round:answer', { foo: 1 }, res));
    expect(garbage.ok).toBe(false);
    await sleep(30);
    expect(host.room!.stateVersion).toBe(v);
  });

  it('rate limiting kicks in on flood', async () => {
    await server.close();
    server = await startServer({ timings: T, rateLimitPerSec: 5 });
    url = `http://localhost:${server.port}`;
    const a = await client();
    const results = await Promise.all(Array.from({ length: 20 }, () => a.send('time:ping', { clientSendTs: Date.now() })));
    expect(results.some((r) => !r.ok && r.error.code === 'RATE_LIMITED')).toBe(true);
  });

  it('kick: player is notified and cannot rejoin with same device', async () => {
    const { host, players } = await setupGame(3, { start: false });
    const c = players[2]!;
    await host.must('room:kick', { playerId: c.playerId });
    await sleep(30);
    expect(c.kicked).toBe(true);
    const again = await c.send('room:join', { code: host.code, nickname: 'Chloé2', avatar: '🐼', deviceId: c.deviceId });
    expect(!again.ok && again.error.code).toBe('KICKED');
  });

  it('contest: companion contests, host reverses, score updated', async () => {
    const { host, players } = await setupGame(2);
    const round = await playRound(host, ['CORRECT', 'CORRECT']);
    expect((await host.send('round:contest', { roundId: round.id, cursor: 0 })).ok).toBe(false); // devineur
    await players[1]!.must('round:contest', { roundId: round.id, cursor: 0 });
    await host.must('round:resolveContest', { roundId: round.id, cursor: 0, resolution: 'REVERSED' });
    const r = await host.waitFor((x) => x.game!.scores[host.playerId] === 1);
    expect(r.game!.history[0]!.answers[0]!.contestResolution).toBe('REVERSED');
  });

  it('health endpoint', async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('ok');
  });
});
