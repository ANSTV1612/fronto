/**
 * Bots de test : rejoignent un salon par code et jouent automatiquement.
 * Usage : npm run bots -- --url https://serveur --code K7M3Q --count 3
 * Les bots confirment les passages qui leur sont destinés depuis leur « téléphone compagnon ».
 * Si un bot devient le Totem (transfert), il joue aussi ses manches (réponses aléatoires).
 */
import { AVATARS } from '@fronto/shared';
import { GameClient } from './client.js';

const args = process.argv.slice(2);
const arg = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const url = arg('url', process.env.SERVER_URL ?? 'http://localhost:3001')!;
const code = arg('code');
const count = Number(arg('count', '3'));
const NAMES = ['Robot Rita', 'Bip Boop', 'Hal', 'Wall-y', 'R2', 'Data', 'Marvin', 'Bender'];

if (!code) {
  console.error('Usage: npm run bots -- --code XXXXX [--count 3] [--url http://...]');
  process.exit(1);
}

async function runBot(i: number) {
  const c = new GameClient(url);
  await c.connected();
  await c.join(code!, NAMES[i % NAMES.length]!, AVATARS[(i + 3) % AVATARS.length]!);
  console.log(`[bot ${i}] joined ${code} as ${NAMES[i % NAMES.length]}`);
  const done = new Set<string>();
  c.socket.on('room:snapshot', async () => {
    const r = c.room!;
    const me = r.players.find((p) => p.id === c.playerId);
    if (!me) return;
    if ((r.status === 'SEATING' || r.status === 'LOBBY_OPEN') && !me.declaredLeft) {
      // Placement assisté : déclare son voisin de gauche selon l'ordre actuel.
      const idx = r.seating.order.indexOf(me.id);
      const left = r.seating.order[(idx + 1) % r.seating.order.length];
      if (left && left !== me.id && !done.has(`decl:${left}`)) {
        done.add(`decl:${left}`);
        await c.send('seating:declareLeft', { leftPlayerId: left });
      }
    }
    if (r.status === 'CALIBRATING' && !me.calibrated && !done.has('calib')) {
      done.add('calib');
      await c.send('calibration:done', { profile: null });
    }
    const g = r.game;
    if (!g) return;
    const isTotem = r.settings.totemDeviceId === c.deviceId;
    if (g.phase === 'HANDOFF_PENDING' && g.handoff?.to === c.playerId && !done.has(`ho:${g.handoff.requestedAt}`)) {
      done.add(`ho:${g.handoff.requestedAt}`);
      setTimeout(() => c.send('handoff:confirm', { toPlayerId: c.playerId, source: 'COMPANION' }), 1500 + Math.random() * 1500);
    }
    if (isTotem && g.phase === 'TURN_PREPARE' && g.currentRound && !done.has(`ready:${g.currentRound.id}`)) {
      done.add(`ready:${g.currentRound.id}`);
      setTimeout(() => c.send('turn:ready', { roundId: g.currentRound!.id }), 1000);
    }
    if (isTotem && g.phase === 'PLAYING' && g.currentRound && !done.has(`play:${g.currentRound.id}`)) {
      const round = g.currentRound;
      done.add(`play:${round.id}`);
      let cursor = round.cursor;
      const tick = async () => {
        const cur = c.room?.game;
        if (!cur || cur.phase !== 'PLAYING' || cur.currentRound?.id !== round.id) return;
        await c.send('round:answer', { roundId: round.id, cursor, result: Math.random() < 0.7 ? 'CORRECT' : 'PASS', clientTs: Date.now() });
        cursor++;
        setTimeout(tick, 2500 + Math.random() * 3000);
      };
      setTimeout(tick, 2000);
    }
  });
  c.socket.on('room:kicked', () => {
    console.log(`[bot ${i}] kicked`);
    c.close();
  });
  return c;
}

const bots = await Promise.all(Array.from({ length: count }, (_, i) => runBot(i)));
console.log(`${bots.length} bots actifs. Ctrl+C pour arrêter.`);
process.on('SIGINT', () => {
  for (const b of bots) b.close();
  process.exit(0);
});
