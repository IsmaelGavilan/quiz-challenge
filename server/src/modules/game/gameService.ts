import type { Prisma } from '@prisma/client';
import type { OptionId, PlayerState } from '../../../../shared/contracts.js';
import { QUALIFYING_GROUPS, QUALIFYING_PER_GROUP } from '../../../../shared/qualifying.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError, isUniqueViolation } from '../../utils/errors.js';
import { shuffle } from '../../utils/shuffle.js';
import { assertQualifyingActive } from '../events/eventService.js';
import { scheduleRankingForParticipant } from '../realtime/rankingPublisher.js';
import { isPlayableQuestion } from '../questions/questionRules.js';
import { currentClock, readPlayerState, toPlayerState, useClock } from './playerState.js';
import type { Clock } from '../../utils/clock.js';

const OPTION_IDS: OptionId[] = ['a', 'b', 'c'];

export function setGameClock(clock: Clock): void {
  useClock(clock);
}

export async function startGame(participantId: string): Promise<PlayerState> {
  const state = await prisma.$transaction(async (tx) => {
    await lockSession(tx, participantId);
    const session = await tx.gameSession.findUniqueOrThrow({
      where: { participantId },
      include: { event: true },
    });
    if (session.status === 'COMPLETED') {
      throw new AppError(409, 'ALREADY_COMPLETED', 'La clasificatoria ya está completada.');
    }
    if (session.status === 'IN_PROGRESS') return readPlayerState(participantId, tx);
    assertQualifyingActive(session.event.status);

    const selected = await tx.finalSelection.findMany({
      where: { eventId: session.eventId },
      select: { questionId: true },
    });
    const excluded = selected.map((item) => item.questionId);
    const pool = await tx.question.findMany({
      where: {
        eventId: session.eventId,
        status: 'published',
        phase: 'qualifying',
        ...(excluded.length > 0 ? { id: { notIn: excluded } } : {}),
      },
      include: { translations: true, categoryRef: { select: { slug: true } } },
    });
    const playable = pool.filter(isPlayableQuestion);
    const groups = await tx.category.findMany({
      where: {
        eventId: session.eventId,
        isActive: true,
        isQualifyingPool: true,
        slug: { in: QUALIFYING_GROUPS.map((group) => group.slug) },
      },
    });
    const bySlug = new Map(groups.map((group) => [group.slug, group]));
    const missing: string[] = [];
    const picked: typeof playable = [];
    for (const spec of QUALIFYING_GROUPS) {
      const group = bySlug.get(spec.slug);
      const inGroup = group ? playable.filter((question) => question.categoryId === group.id) : [];
      if (!group || inGroup.length < QUALIFYING_PER_GROUP) {
        missing.push(spec.name);
        continue;
      }
      picked.push(...shuffle(inGroup).slice(0, QUALIFYING_PER_GROUP));
    }
    if (missing.length > 0) {
      throw new AppError(409, 'NOT_ENOUGH_QUESTIONS', 'No hay 3 preguntas publicadas en cada grupo.', {
        groups: missing.join(', '),
      });
    }

    const chosen = shuffle(picked);
    const assigned = chosen.map((question, position) => ({
      question,
      position,
      optionOrder: shuffle(OPTION_IDS).join(','),
    }));
    await tx.sessionQuestion.createMany({
      data: assigned.map(({ question, position, optionOrder }) => ({
        sessionId: session.id,
        questionId: question.id,
        position,
        optionOrder,
        correctOptionId: question.correctOptionId,
        category: question.categoryRef.slug,
      })),
    });
    await tx.sessionQuestionTranslation.createMany({
      data: assigned.flatMap(({ question, position }) =>
        question.translations.map((translation) => ({
          sessionId: session.id,
          position,
          language: translation.language,
          text: translation.text,
          optionA: translation.optionA,
          optionB: translation.optionB,
          optionC: translation.optionC,
        })),
      ),
    });
    await tx.gameSession.update({
      where: { id: session.id },
      data: {
        status: 'IN_PROGRESS',
        startedAt: currentClock().now(),
        currentQuestionIndex: 0,
      },
    });
    return readPlayerState(participantId, tx);
  });
  await scheduleRankingForParticipant(participantId);
  return state;
}

export async function answerQuestion(
  participantId: string,
  questionId: string,
  optionId: OptionId,
): Promise<PlayerState> {
  const state = await prisma.$transaction(async (tx) => {
    await lockSession(tx, participantId);
    const session = await tx.gameSession.findUniqueOrThrow({
      where: { participantId },
      include: {
        event: true,
        questions: true,
        answers: true,
      },
    });

    const current = session.questions.find((item) => item.position === session.currentQuestionIndex) ?? null;
    const existing = session.answers.find((item) => item.questionId === questionId) ?? null;
    if (existing) {
      if (existing.selectedOptionId === optionId) return readPlayerState(participantId, tx);
      if (existing.isCorrect) throw new AppError(409, 'ALREADY_ANSWERED', 'Esa pregunta ya tiene respuesta.');
      if (session.status !== 'IN_PROGRESS' && session.status !== 'COMPLETED') {
        throw new AppError(409, 'QUESTION_NOT_ACTIVE', 'Esa pregunta no está activa.');
      }
      if (!current || current.questionId !== questionId) {
        throw new AppError(409, 'QUESTION_NOT_ACTIVE', 'Esa pregunta no está activa.');
      }
      assertQualifyingActive(session.event.status);
      const now = currentClock().now();
      const isCorrect = current.correctOptionId === optionId;
      await tx.playerAnswer.update({
        where: { id: existing.id },
        data: { selectedOptionId: optionId, isCorrect, answeredAt: now },
      });
      if (session.status === 'COMPLETED' && session.startedAt) {
        const correctAnswers = session.answers.filter((item) => (item.questionId === questionId ? isCorrect : item.isCorrect)).length;
        await tx.gameSession.update({ where: { id: session.id }, data: { finishedAt: now } });
        await tx.gameResult.update({
          where: { sessionId: session.id },
          data: {
            correctAnswers,
            incorrectAnswers: session.answers.length - correctAnswers,
            durationMs: Math.max(0, now.getTime() - session.startedAt.getTime()),
            completedAt: now,
          },
        });
      }
      return readPlayerState(participantId, tx);
    }
    if (session.status === 'COMPLETED') {
      throw new AppError(409, 'ALREADY_COMPLETED', 'La clasificatoria ya está completada.');
    }
    if (session.status !== 'IN_PROGRESS' || !current || current.questionId !== questionId) {
      throw new AppError(409, 'QUESTION_NOT_ACTIVE', 'Esa pregunta no está activa.');
    }
    assertQualifyingActive(session.event.status);

    const now = currentClock().now();
    const isCorrect = current.correctOptionId === optionId;
    try {
      await tx.playerAnswer.create({
        data: {
          sessionId: session.id,
          questionId,
          selectedOptionId: optionId,
          isCorrect,
          answeredAt: now,
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await tx.playerAnswer.findUnique({
        where: { sessionId_questionId: { sessionId: session.id, questionId } },
      });
      if (raced && raced.selectedOptionId === optionId) return readPlayerState(participantId, tx);
      throw new AppError(409, 'ALREADY_ANSWERED', 'Esa pregunta ya tiene respuesta.');
    }

    const isLast = session.currentQuestionIndex >= session.questions.length - 1;
    if (isLast) {
      if (!session.startedAt) throw new AppError(500, 'INTERNAL', 'La partida no tiene hora de inicio.');
      const correctAnswers = session.answers.filter((item) => item.isCorrect).length + (isCorrect ? 1 : 0);
      const answeredCount = session.answers.length + 1;
      await tx.gameSession.update({
        where: { id: session.id },
        data: { status: 'COMPLETED', finishedAt: now },
      });
      await tx.gameResult.upsert({
        where: { sessionId: session.id },
        create: {
          sessionId: session.id,
          correctAnswers,
          incorrectAnswers: answeredCount - correctAnswers,
          durationMs: Math.max(0, now.getTime() - session.startedAt.getTime()),
          completedAt: now,
        },
        update: {},
      });
    }

    return readPlayerState(participantId, tx);
  });
  await scheduleRankingForParticipant(participantId);
  return state;
}

export async function advanceQuestion(participantId: string): Promise<PlayerState> {
  return prisma.$transaction(async (tx) => {
    await lockSession(tx, participantId);
    const session = await tx.gameSession.findUniqueOrThrow({
      where: { participantId },
      include: { event: true, questions: true, answers: true },
    });
    if (session.status === 'REGISTERED') {
      throw new AppError(409, 'NOT_STARTED', 'La partida todavía no ha empezado.');
    }
    const current = session.questions.find((item) => item.position === session.currentQuestionIndex) ?? null;
    if (!current) throw new AppError(409, 'QUESTION_NOT_ACTIVE', 'No hay pregunta activa.');
    const answered = session.answers.some((item) => item.questionId === current.questionId);
    if (!answered) throw new AppError(409, 'ANSWER_REQUIRED', 'Responde antes de continuar.');
    const isLast = session.currentQuestionIndex >= session.questions.length - 1;
    if (isLast || session.status === 'COMPLETED') return readPlayerState(participantId, tx);
    assertQualifyingActive(session.event.status);
    await tx.gameSession.update({
      where: { id: session.id },
      data: { currentQuestionIndex: session.currentQuestionIndex + 1 },
    });
    return readPlayerState(participantId, tx);
  });
}

export async function playerState(participantId: string): Promise<PlayerState> {
  return readPlayerState(participantId);
}

export { toPlayerState };

async function lockSession(tx: Prisma.TransactionClient, participantId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "GameSession" WHERE "participantId" = ${participantId} FOR UPDATE
  `;
  if (rows.length === 0) throw new AppError(404, 'SESSION_NOT_FOUND', 'No hay partida.');
}
