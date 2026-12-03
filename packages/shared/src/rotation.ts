import type { Player, PlayerId, PresenceStatus, RotationDirection } from './types';

const SKIPPED: PresenceStatus[] = ['LEFT', 'KICKED'];

export function isActive(p: Pick<Player, 'presence'> | undefined): boolean {
  return !!p && !SKIPPED.includes(p.presence);
}

/** Pas d'avancement dans `order` selon le sens. order[i+1] = voisin de gauche (sens horaire). */
export function step(direction: RotationDirection): 1 | -1 {
  return direction === 'CLOCKWISE' ? 1 : -1;
}

/**
 * Prochain joueur actif après `currentId` dans le sens choisi.
 * Retourne null s'il n'y a aucun autre joueur actif.
 */
export function getNext(
  order: PlayerId[],
  currentId: PlayerId,
  direction: RotationDirection,
  players: Pick<Player, 'id' | 'presence'>[],
): PlayerId | null {
  const n = order.length;
  if (n === 0) return null;
  const idx = order.indexOf(currentId);
  if (idx < 0) return null;
  const byId = new Map(players.map((p) => [p.id, p]));
  const s = step(direction);
  for (let k = 1; k < n; k++) {
    const cand = order[(((idx + s * k) % n) + n) % n]!;
    if (isActive(byId.get(cand))) return cand;
  }
  return null;
}

/** Voisins physiques (gauche/droite) d'un joueur, en ignorant les joueurs partis. */
export function getNeighbors(
  order: PlayerId[],
  id: PlayerId,
  players: Pick<Player, 'id' | 'presence'>[],
): { left: PlayerId | null; right: PlayerId | null } {
  return {
    left: getNext(order, id, 'CLOCKWISE', players),
    right: getNext(order, id, 'COUNTER_CLOCKWISE', players),
  };
}

/** Joueur à gauche = sens horaire. Côté vers lequel pointer la flèche de passage. */
export function handoffArrowSide(direction: RotationDirection): 'LEFT' | 'RIGHT' {
  return direction === 'CLOCKWISE' ? 'LEFT' : 'RIGHT';
}

/** File complète des tours : `turnsPerPlayer` tours du cercle depuis `firstId`. */
export function buildTurnQueue(
  order: PlayerId[],
  firstId: PlayerId,
  direction: RotationDirection,
  turnsPerPlayer: number,
): PlayerId[] {
  const n = order.length;
  const start = order.indexOf(firstId);
  if (start < 0 || n === 0) return [];
  const s = step(direction);
  const lap: PlayerId[] = [];
  for (let k = 0; k < n; k++) lap.push(order[(((start + s * k) % n) + n) % n]!);
  const q: PlayerId[] = [];
  for (let t = 0; t < turnsPerPlayer; t++) q.push(...lap);
  return q;
}

/** Recoud le cercle après le départ d'un joueur. */
export function removeFromCircle(order: PlayerId[], id: PlayerId): PlayerId[] {
  return order.filter((x) => x !== id);
}

/** Ajoute un nouveau joueur à la fin du cercle (avant le premier). */
export function addToCircle(order: PlayerId[], id: PlayerId): PlayerId[] {
  return order.includes(id) ? order : [...order, id];
}

export function isValidOrder(order: PlayerId[], playerIds: PlayerId[]): boolean {
  if (order.length !== playerIds.length) return false;
  const set = new Set(order);
  if (set.size !== order.length) return false;
  return playerIds.every((p) => set.has(p));
}

export type CircleConflict =
  | { kind: 'MISSING_DECLARATION'; playerId: PlayerId }
  | { kind: 'SELF'; playerId: PlayerId }
  | { kind: 'DUPLICATE_LEFT'; leftId: PlayerId; claimedBy: PlayerId[] }
  | { kind: 'UNKNOWN_PLAYER'; playerId: PlayerId }
  | { kind: 'SUBCYCLE'; cycle: PlayerId[] };

export type CircleReconstruction = { ok: true; order: PlayerId[] } | { ok: false; conflicts: CircleConflict[] };

/**
 * Placement assisté : chaque joueur déclare qui est à sa gauche.
 * Reconstruit un cycle unique couvrant tous les joueurs (sens horaire : order[i+1] = gauche de order[i]).
 */
export function reconstructCircle(
  playerIds: PlayerId[],
  declaredLeft: Record<PlayerId, PlayerId | undefined>,
): CircleReconstruction {
  const conflicts: CircleConflict[] = [];
  const ids = new Set(playerIds);
  const claimedBy = new Map<PlayerId, PlayerId[]>();
  for (const p of playerIds) {
    const l = declaredLeft[p];
    if (!l) {
      conflicts.push({ kind: 'MISSING_DECLARATION', playerId: p });
      continue;
    }
    if (l === p) {
      conflicts.push({ kind: 'SELF', playerId: p });
      continue;
    }
    if (!ids.has(l)) {
      conflicts.push({ kind: 'UNKNOWN_PLAYER', playerId: l });
      continue;
    }
    claimedBy.set(l, [...(claimedBy.get(l) ?? []), p]);
  }
  for (const [leftId, by] of claimedBy) if (by.length > 1) conflicts.push({ kind: 'DUPLICATE_LEFT', leftId, claimedBy: by });
  if (conflicts.length) return { ok: false, conflicts };

  // Tous déclarés, déclarations injectives → permutation ; vérifier un seul cycle.
  const start = playerIds[0];
  if (start === undefined) return { ok: true, order: [] };
  const order: PlayerId[] = [start];
  let cur = declaredLeft[start]!;
  while (cur !== start) {
    order.push(cur);
    cur = declaredLeft[cur]!;
  }
  if (order.length !== playerIds.length) {
    const seen = new Set<PlayerId>();
    for (const p of playerIds) {
      if (seen.has(p)) continue;
      const cyc: PlayerId[] = [];
      let c = p;
      while (!seen.has(c)) {
        seen.add(c);
        cyc.push(c);
        c = declaredLeft[c]!;
      }
      conflicts.push({ kind: 'SUBCYCLE', cycle: cyc });
    }
    return { ok: false, conflicts };
  }
  return { ok: true, order };
}
