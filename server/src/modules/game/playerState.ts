import type { Language, Prisma, PrismaClient } from '@prisma/client';
import type { OfficialResult, OptionId, PlayerState, PublicQuestion, RevealedAnswer } from '../../../../shared/contracts.js';
import type { Clock } from '../../utils/clock.js';
import { systemClock } from '../../utils/clock.js';
import { AppError } from '../../utils/errors.js';
import { prisma } from '../../plugins/prisma.js';

type Db = Prisma.TransactionClient | PrismaClient;

const OPTION_IDS = new Set<OptionId>(['a', 'b', 'c']);

const sessionInclude = {
  participant: { include: { department: true } },
  questions: {
    orderBy: { position: 'asc' as const },
    include: { translations: true },
  },
  answers: true,
  result: true,
} satisfies Prisma.GameSessionInclude;

type LoadedSession = Prisma.GameSessionGetPayload<{ include: typeof sessionInclude }>;

let activeClock: Clock = systemClock;

export function useClock(clock: Clock): void {
  activeClock = clock;
}

export function currentClock(): Clock {
  return activeClock;
}

export async function readPlayerState(participantId: string, db: Db = prisma): Promise<PlayerState> {
  const session = await db.gameSession.findUnique({
    where: { participantId },
    include: sessionInclude,
  });
  if (!session) throw new AppError(404, 'SESSION_NOT_FOUND', 'No hay partida.');
  return toPlayerState(session);
}

export function toPlayerState(session: LoadedSession): PlayerState {
  const current = session.questions.find((item) => item.position === session.currentQuestionIndex) ?? null;
  const answer = current
    ? session.answers.find((item) => item.questionId === current.questionId) ?? null
    : null;
  const question = current && session.status !== 'REGISTERED' ? toPublicQuestion(current, session.participant.language) : null;
  const revealed = answer && current ? toRevealed(answer, current.correctOptionId) : null;
  const correctCount = session.answers.filter((item) => item.isCorrect).length;
  return {
    participant: {
      nickname: session.participant.nickname,
      departmentId: session.participant.department.slug,
      departmentName: session.participant.department.name,
      language: session.participant.language,
    },
    session: {
      status: session.status,
      startedAt: session.startedAt?.toISOString() ?? null,
      finishedAt: session.finishedAt?.toISOString() ?? null,
      serverNow: activeClock.now().toISOString(),
      currentQuestionIndex: session.currentQuestionIndex,
      totalQuestions: session.questions.length,
      answeredCount: session.answers.length,
      correctCount,
    },
    question,
    revealed,
    result: session.result ? toResult(session) : null,
  };
}

function toPublicQuestion(
  row: LoadedSession['questions'][number],
  language: Language,
): PublicQuestion | null {
  const translation = row.translations.find((item) => item.language === language);
  if (!translation) return null;
  const texts: Record<OptionId, string> = {
    a: translation.optionA,
    b: translation.optionB,
    c: translation.optionC,
  };
  const options = row.optionOrder
    .split(',')
    .filter((id): id is OptionId => OPTION_IDS.has(id as OptionId))
    .map((id) => ({ id, text: texts[id] }));
  return {
    id: row.questionId,
    category: row.category,
    prompt: translation.text,
    options,
  };
}

function toRevealed(
  answer: { selectedOptionId: string; isCorrect: boolean },
  correctOptionId: string,
): RevealedAnswer | null {
  if (!OPTION_IDS.has(answer.selectedOptionId as OptionId) || !OPTION_IDS.has(correctOptionId as OptionId)) {
    return null;
  }
  return {
    selectedOptionId: answer.selectedOptionId as OptionId,
    correctOptionId: correctOptionId as OptionId,
    isCorrect: answer.isCorrect,
  };
}

function toResult(session: LoadedSession): OfficialResult | null {
  if (!session.result) return null;
  const total = session.questions.length;
  const accuracyPercent = total === 0 ? 0 : Math.round((session.result.correctAnswers / total) * 100);
  return {
    correctAnswers: session.result.correctAnswers,
    incorrectAnswers: session.result.incorrectAnswers,
    totalQuestions: total,
    accuracyPercent,
    durationMs: session.result.durationMs,
    completedAt: session.result.completedAt.toISOString(),
  };
}
