/**
 * Test de bout en bout contre un serveur réel (local ou déployé) :
 * 4 clients, salon, placement assisté, calibration, partie complète (1 tour chacun), passations, podium.
 * Usage : npm run e2e -w server -- --url https://fronto-server.onrender.com [--players 4]
 */
import { GameClient } from './client.js';

const args = process.argv.slice(2);
const arg = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const url = arg('url', 'http://localhost:3001')!;
const n = Number(arg('players', '4'));
const NAMES = ['Alice', 'Bob', 'Chloé', 'David', 'Emma', 'Farid'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s] ${m}`);

const players: GameClient[] = [];
try {
  for (let i = 0; i < n; i++) {
    const c = new GameClient(url);
    await c.connected();
    if (i === 0) await c.create(NAMES[0]!);
    else await c.join(players[0]!.code.toLowerCase(), NAMES[i]!);
    players.push(c);
  }
  const host = players[0]!;
  log(`salon ${host.code} créé, ${n} joueurs connectés`);
  await host.waitFor((r) => r.players.length === n, 10_000, 'all joined');
  await host.must('settings:update', { patch: { roundDurationSec: 30, turnsPerPlayer: 1 } });
  await host.must('room:toSeating', {});
  for (let i = 0; i < n; i++) await players[i]!.must('seating:declareLeft', { leftPlayerId: players[(i + 1) % n]!.playerId });
  await host.must('seating:applyDeclarations', {});
  await host.must('seating:confirm', {});
  log('cercle reconstruit et confirmé');
  for (const p of players) await p.must('calibration:done', { profile: null });
  await host.must('game:start', {});
  log('partie lancée');

  const byId = new Map(players.map((p) => [p.playerId, p]));
  for (let turn = 0; turn < n; turn++) {
    const r0 = await host.waitFor((r) => r.game?.phase === 'TURN_PREPARE' && !!r.game.currentRound?.deck, 15_000, 'TURN_PREPARE');
    const round = r0.game!.currentRound!;
    const guesser = byId.get(round.guesserId)!;
    const guesserView = guesser.room!.game!.currentRound;
    const leak = guesserView?.deck || (guesserView as { word?: string } | undefined)?.word;
    if (leak && guesser.deviceId !== r0.settings.totemDeviceId) throw new Error('le devineur reçoit le mot !');
    await host.must('turn:ready', { roundId: round.id });
    await host.waitFor((r) => r.game?.phase === 'PLAYING', 10_000, 'PLAYING');
    const answers: ('CORRECT' | 'PASS')[] = ['CORRECT', 'CORRECT', 'PASS', 'CORRECT'];
    for (let i = 0; i < answers.length; i++) {
      await host.must('round:answer', { roundId: round.id, cursor: i, result: answers[i]!, clientTs: Date.now() });
      await sleep(300);
    }
    log(`manche ${turn + 1}/${n} : ${r0.players.find((p) => p.id === round.guesserId)?.nickname} devine, ${answers.length} réponses envoyées`);
    const s = await host.waitFor((r) => r.game?.phase === 'ROUND_SUMMARY' || r.game?.phase === 'GAME_OVER', 45_000, 'fin de manche');
    if (s.game!.phase === 'GAME_OVER') break;
    await host.must('summary:continue', {});
    const h = await host.waitFor((r) => r.game?.phase === 'HANDOFF_PENDING' || r.game?.phase === 'GAME_OVER', 15_000, 'handoff');
    if (h.game!.phase === 'GAME_OVER') break;
    const to = h.game!.handoff!.to;
    await sleep(Math.max(0, h.game!.handoff!.armedAt - Date.now()) + 300);
    await byId.get(to)!.must('handoff:confirm', { toPlayerId: to, source: 'COMPANION' });
    log(`passation confirmée depuis le téléphone de ${h.players.find((p) => p.id === to)?.nickname}`);
  }
  const end = await host.waitFor((r) => r.status === 'FINISHED' || r.game?.phase === 'GAME_OVER', 60_000, 'GAME_OVER');
  const scores = end.game?.scores ?? {};
  log(`FIN — scores : ${end.players.map((p) => `${p.nickname}=${(scores as Record<string, number>)[p.id] ?? '?'}`).join(', ')}`);
  console.log('E2E OK');
} catch (e) {
  console.error('E2E ÉCHEC :', (e as Error).message);
  process.exitCode = 1;
} finally {
  for (const p of players) p.close();
  setTimeout(() => process.exit(), 200);
}
