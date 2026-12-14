import type { GameResult, GameSession, ScoreSummary } from '../types/domain';
import { getElapsedMs } from './timer';

export function summarizeScore(session: {
  questions: readonly { id: string }[];
  answers: readonly { correct: boolean }[];
}): ScoreSummary {
  const correctCount = session.answers.filter((answer) => answer.correct).length;
  const incorrectCount = session.answers.filter((answer) => !answer.correct).length;
  const totalQuestions = session.questions.length;
  const accuracyPercent =
    totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 100);

  return { correctCount, incorrectCount, totalQuestions, accuracyPercent };
}

export function toGameResult(session: GameSession): GameResult | null {
  if (!session.finishedAt || session.answers.length !== session.questions.length) return null;
  const score = summarizeScore(session);
  return {
    sessionId: session.id,
    eventId: session.eventId,
    participantId: session.participant.id,
    nickname: session.participant.nickname,
    departmentId: session.participant.departmentId,
    ...score,
    elapsedMs: getElapsedMs(session, Date.parse(session.finishedAt)),
    finishedAt: session.finishedAt,
    stage: 'qualifying',
  };
}
