import type { RankableParticipant, RankingEntry } from '../types/domain';

/**
 * Primero más aciertos. A igualdad de aciertos, menos tiempo.
 * El apodo solo desempata para que el orden sea estable.
 */
export function compareRanking(left: RankableParticipant, right: RankableParticipant): number {
  if (right.correctCount !== left.correctCount) return right.correctCount - left.correctCount;
  if (left.elapsedMs !== right.elapsedMs) return left.elapsedMs - right.elapsedMs;
  return left.nickname.localeCompare(right.nickname, 'es');
}

export function buildRanking(entries: readonly RankableParticipant[]): RankingEntry[] {
  return [...entries].sort(compareRanking).map((entry, index) => ({
    position: index + 1,
    participantId: entry.participantId,
    nickname: entry.nickname,
    departmentId: entry.departmentId,
    correctCount: entry.correctCount,
    elapsedMs: entry.elapsedMs,
    answeredCount: entry.answeredCount,
    status: entry.status,
    isDemo: entry.isDemo,
  }));
}
