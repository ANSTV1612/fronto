import { describe, expect, it } from 'vitest';
import { buildTurnQueue, getNeighbors, getNext, handoffArrowSide, isValidOrder, reconstructCircle, removeFromCircle } from '../src';

const P = (ids: string[], left: string[] = []) => ids.map((id) => ({ id, presence: left.includes(id) ? ('LEFT' as const) : ('CONNECTED' as const) }));
const order = ['A', 'B', 'C', 'D'];

describe('getNext', () => {
  it('clockwise A→B→C→D→A', () => {
    expect(getNext(order, 'A', 'CLOCKWISE', P(order))).toBe('B');
    expect(getNext(order, 'D', 'CLOCKWISE', P(order))).toBe('A');
  });
  it('counter-clockwise A→D→C', () => {
    expect(getNext(order, 'A', 'COUNTER_CLOCKWISE', P(order))).toBe('D');
    expect(getNext(order, 'D', 'COUNTER_CLOCKWISE', P(order))).toBe('C');
  });
  it('skips LEFT/KICKED players', () => {
    expect(getNext(order, 'A', 'CLOCKWISE', P(order, ['B']))).toBe('C');
    expect(getNext(order, 'A', 'CLOCKWISE', P(order, ['B', 'C', 'D']))).toBeNull();
  });
  it('does not skip grace-disconnected players', () => {
    const ps = P(order).map((p) => (p.id === 'B' ? { ...p, presence: 'DISCONNECTED_GRACE' as const } : p));
    expect(getNext(order, 'A', 'CLOCKWISE', ps)).toBe('B');
  });
  it('handles unknown id and empty order', () => {
    expect(getNext(order, 'Z', 'CLOCKWISE', P(order))).toBeNull();
    expect(getNext([], 'A', 'CLOCKWISE', [])).toBeNull();
  });
  it('2 players', () => {
    expect(getNext(['A', 'B'], 'B', 'CLOCKWISE', P(['A', 'B']))).toBe('A');
  });
});

describe('neighbors & arrow', () => {
  it('left is clockwise neighbor', () => {
    expect(getNeighbors(order, 'A', P(order))).toEqual({ left: 'B', right: 'D' });
  });
  it('arrow side', () => {
    expect(handoffArrowSide('CLOCKWISE')).toBe('LEFT');
    expect(handoffArrowSide('COUNTER_CLOCKWISE')).toBe('RIGHT');
  });
});

describe('buildTurnQueue', () => {
  it('builds laps from first player', () => {
    expect(buildTurnQueue(order, 'C', 'CLOCKWISE', 2)).toEqual(['C', 'D', 'A', 'B', 'C', 'D', 'A', 'B']);
    expect(buildTurnQueue(order, 'C', 'COUNTER_CLOCKWISE', 1)).toEqual(['C', 'B', 'A', 'D']);
  });
  it('invalid first returns empty', () => {
    expect(buildTurnQueue(order, 'Z', 'CLOCKWISE', 1)).toEqual([]);
  });
  it('12 players', () => {
    const o = Array.from({ length: 12 }, (_, i) => `P${i}`);
    expect(buildTurnQueue(o, 'P0', 'CLOCKWISE', 3)).toHaveLength(36);
  });
});

describe('circle edits', () => {
  it('remove re-stitches', () => {
    const o = removeFromCircle(order, 'B');
    expect(getNext(o, 'A', 'CLOCKWISE', P(o))).toBe('C');
  });
  it('isValidOrder', () => {
    expect(isValidOrder(['B', 'A'], ['A', 'B'])).toBe(true);
    expect(isValidOrder(['A', 'A'], ['A', 'B'])).toBe(false);
    expect(isValidOrder(['A'], ['A', 'B'])).toBe(false);
  });
});

describe('reconstructCircle', () => {
  it('valid cycle', () => {
    const r = reconstructCircle(order, { A: 'B', B: 'C', C: 'D', D: 'A' });
    expect(r).toEqual({ ok: true, order: ['A', 'B', 'C', 'D'] });
  });
  it('2 players', () => {
    expect(reconstructCircle(['A', 'B'], { A: 'B', B: 'A' })).toEqual({ ok: true, order: ['A', 'B'] });
  });
  it('missing declaration', () => {
    const r = reconstructCircle(order, { A: 'B', B: 'C', C: 'D' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflicts).toContainEqual({ kind: 'MISSING_DECLARATION', playerId: 'D' });
  });
  it('duplicate left', () => {
    const r = reconstructCircle(order, { A: 'B', B: 'A', C: 'A', D: 'C' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflicts).toContainEqual({ kind: 'DUPLICATE_LEFT', leftId: 'A', claimedBy: ['B', 'C'] });
  });
  it('self & unknown', () => {
    const r = reconstructCircle(['A', 'B'], { A: 'A', B: 'Z' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflicts.map((c) => c.kind).sort()).toEqual(['SELF', 'UNKNOWN_PLAYER']);
  });
  it('subcycles', () => {
    const r = reconstructCircle(order, { A: 'B', B: 'A', C: 'D', D: 'C' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflicts.filter((c) => c.kind === 'SUBCYCLE')).toHaveLength(2);
  });
});
