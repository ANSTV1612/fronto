import type { AnswerRecord, PlayerId } from './types';

export function answerPoints(a: AnswerRecord, skipPenalty: 0 | -1): number {
  if (a.result === 'CORRECT') return a.contestResolution === 'REVERSED' ? 0 : 1;
  if (a.result === 'PASS') return a.contestResolution === 'REVERSED' ? 1 : skipPenalty;
  return 0;
}

export function roundPoints(answers: AnswerRecord[], skipPenalty: 0 | -1): number {
  return answers.reduce((s, a) => s + answerPoints(a, skipPenalty), 0);
}

export function computeScores(
  playerIds: PlayerId[],
  rounds: { guesserId: PlayerId; answers: AnswerRecord[] }[],
  skipPenalty: 0 | -1,
): Record<PlayerId, number> {
  const scores: Record<PlayerId, number> = {};
  for (const p of playerIds) scores[p] = 0;
  for (const r of rounds) scores[r.guesserId] = (scores[r.guesserId] ?? 0) + roundPoints(r.answers, skipPenalty);
  return scores;
}

export interface RankingEntry {
  playerId: PlayerId;
  score: number;
  rank: number;
}

/** Classement avec ex-aequo (rang « olympique » 1,1,3). */
export function ranking(scores: Record<PlayerId, number>): RankingEntry[] {
  const sorted = Object.entries(scores)
    .map(([playerId, score]) => ({ playerId, score }))
    .sort((a, b) => b.score - a.score);
  let rank = 0;
  let prev: number | null = null;
  return sorted.map((e, i) => {
    if (e.score !== prev) rank = i + 1;
    prev = e.score;
    return { ...e, rank };
  });
}
