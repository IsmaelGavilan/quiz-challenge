import { describe, expect, it } from 'vitest';
import type { RankableParticipant } from '../types/domain';
import { buildRanking } from '../utils/ranking';

describe('ranking', () => {
  it('ordena por aciertos descendentes y, en empate, por tiempo ascendente', () => {
    const entries: RankableParticipant[] = [
      row('ana', 'Ana', 18, 100_000, 'completed', 20),
      row('bea', 'Bea', 18, 90_000, 'completed', 20),
      row('dina', 'Dina', 18, 90_000, 'completed', 20),
      row('cal', 'Cal', 10, 10_000, 'playing', 12),
    ];

    const ranking = buildRanking(entries);
    expect(ranking.map((entry) => entry.nickname)).toEqual(['Bea', 'Dina', 'Ana', 'Cal']);
    expect(ranking.map((entry) => entry.position)).toEqual([1, 2, 3, 4]);
    expect(ranking.find((entry) => entry.nickname === 'Cal')?.status).toBe('playing');
    expect(ranking.find((entry) => entry.nickname === 'Bea')?.status).toBe('completed');
  });
});

function row(
  participantId: string,
  nickname: string,
  correctCount: number,
  elapsedMs: number,
  status: RankableParticipant['status'],
  answeredCount: number,
): RankableParticipant {
  return {
    participantId,
    nickname,
    departmentId: 'it',
    correctCount,
    elapsedMs,
    answeredCount,
    status,
    isDemo: true,
  };
}
