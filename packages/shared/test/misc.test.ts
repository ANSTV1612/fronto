import { describe, expect, it } from 'vitest';
import { C2S, computeClockOffset, computeScores, generateRoomCode, isRoomCodeFormat, ranking, sanitizeNickname, type AnswerRecord } from '../src';

const ans = (result: AnswerRecord['result'], extra: Partial<AnswerRecord> = {}): AnswerRecord => ({
  cursor: 0, wordId: 'w', word: 'w', result, serverTs: 0, contested: false, ...extra,
});

describe('scoring', () => {
  it('counts correct answers, skip penalty, reversed contests', () => {
    const rounds = [
      { guesserId: 'A', answers: [ans('CORRECT'), ans('PASS'), ans('CORRECT', { contested: true, contestResolution: 'REVERSED' })] },
      { guesserId: 'B', answers: [ans('PASS', { contestResolution: 'REVERSED' }), ans('TIMEOUT')] },
    ];
    expect(computeScores(['A', 'B', 'C'], rounds, 0)).toEqual({ A: 1, B: 1, C: 0 });
    expect(computeScores(['A', 'B'], rounds, -1)).toEqual({ A: 0, B: 1 });
  });
  it('ranking handles ties', () => {
    expect(ranking({ A: 3, B: 5, C: 3, D: 1 }).map((r) => `${r.playerId}${r.rank}`)).toEqual(['B1', 'A2', 'C2', 'D4']);
  });
});

describe('room codes', () => {
  it('generates valid codes', () => {
    for (let i = 0; i < 500; i++) expect(isRoomCodeFormat(generateRoomCode())).toBe(true);
  });
  it('rejects ambiguous chars', () => {
    expect(isRoomCodeFormat('ABC0O')).toBe(false);
    expect(isRoomCodeFormat('ABCD')).toBe(false);
  });
});

describe('clock', () => {
  it('estimates offset with symmetric rtt', () => {
    const r = computeClockOffset([
      { clientSend: 1000, serverTs: 5050, clientRecv: 1100 },
      { clientSend: 2000, serverTs: 6020, clientRecv: 2040 },
      { clientSend: 3000, serverTs: 7500, clientRecv: 3900 },
    ]);
    expect(r?.offset).toBe(4000);
  });
  it('returns null on empty', () => expect(computeClockOffset([])).toBeNull());
});

describe('protocol', () => {
  it('sanitizes nicknames', () => {
    expect(sanitizeNickname('  Bob\u0000  le\tchat ')).toBe('Bob le chat');
    expect(C2S['room:join'].safeParse({ actionId: 'abcdefgh1', code: 'k7m3q', nickname: ' A ', avatar: '🦊', deviceId: 'd' }).success).toBe(false);
    const ok = C2S['room:join'].safeParse({ actionId: 'abcdefgh1', code: 'k7m3q', nickname: 'Al', avatar: '🦊', deviceId: 'd' });
    expect(ok.success && ok.data.code).toBe('K7M3Q');
  });
  it('rejects bad settings', () => {
    expect(C2S['settings:update'].safeParse({ actionId: 'abcdefgh1', patch: { roundDurationSec: 33 } }).success).toBe(false);
    expect(C2S['settings:update'].safeParse({ actionId: 'abcdefgh1', patch: { roundDurationSec: 60 } }).success).toBe(true);
  });
});
