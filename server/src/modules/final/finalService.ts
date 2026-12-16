import { randomUUID } from 'node:crypto';
import type { FinalStatus, Prisma } from '@prisma/client';
import {
  FINAL_COUNTDOWN_MS,
  FINAL_QUESTION_COUNT,
  FINAL_QUESTION_TIME_MAX_MS,
  FINAL_QUESTION_TIME_MS,
  FINAL_QUESTION_TIME_TEST_MIN_MS,
  FINALIST_COUNT,
  type FinalAdminView,
  type FinalCandidate,
  type FinalOptionId,
  type FinalOutcome,
  type FinalPlayerView,
  type FinalProposal,
  type FinalQuestionView,
  type FinalRankingRow,
  type FinalSnapshot,
} from '../../../../shared/final.js';
import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError, isUniqueViolation } from '../../utils/errors.js';
import { writeAudit } from '../admin/audit.js';
import { getCurrentEvent } from '../events/eventService.js';
import { isPlayableQuestion } from '../questions/questionRules.js';
import { compareCompleted } from '../realtime/rankingService.js';
import { currentClock } from '../game/playerState.js';
import { scheduleRankingRefresh } from '../realtime/rankingPublisher.js';
import { emitFinal } from './finalPublisher.js';
import { connectedFinalistIds } from './finalPresence.js';

const STARTED: FinalStatus[] = [
  'COUNTDOWN',
  'QUESTION_ACTIVE',
  'QUESTION_CLOSED',
  'BETWEEN_QUESTIONS',
  'COMPLETED',
];

const roundInclude = {
  event: true,
  participants: {
    orderBy: { qualifyingRank: 'asc' as const },
    include: { participant: { include: { department: true } } },
  },
  questions: {
    orderBy: { position: 'asc' as const },
    include: { translations: true, answers: true },
  },
  results: {
    orderBy: { sortIndex: 'asc' as const },
    include: { participant: { include: { department: true } } },
  },
} satisfies Prisma.FinalRoundInclude;

type LoadedRound = Prisma.FinalRoundGetPayload<{ include: typeof roundInclude }>;

let instanceId = randomUUID();

export function resetFinalRuntime(): void {
  instanceId = randomUUID();
}

export async function assertFinalQuestionsEditable(eventId: string): Promise<void> {
  const round = await prisma.finalRound.findUnique({ where: { eventId } });
  if (!round) return;
  if (round.status !== 'NOT_READY' && round.status !== 'READY') {
    throw new AppError(409, 'FINAL_LOCKED', 'La final ya está preparada y no admite cambios.');
  }
}

export async function proposeFinalists(eventId: string): Promise<FinalProposal> {
  const ranked = await completedQualifiers(eventId);
  const round = await prisma.finalRound.findUnique({
    where: { eventId },
    include: { participants: true },
  });
  const confirmedIds = new Set(round?.participants.map((item) => item.participantId) ?? []);
  const slots = FINALIST_COUNT;
  const candidates: FinalCandidate[] = ranked.map((row, index) => ({
    nickname: row.nickname,
    departmentId: row.departmentId,
    departmentName: row.departmentName,
    correctAnswers: row.correctAnswers,
    durationMs: row.durationMs,
    proposed: confirmedIds.size > 0 ? confirmedIds.has(row.participantId) : index < slots,
  }));
  return {
    slots,
    eligible: ranked.length,
    shortfall: ranked.length < slots,
    confirmed: confirmedIds.size > 0,
    candidates,
  };
}

export async function confirmFinalists(input: { eventId: string; actorId: string; ip: string }): Promise<FinalProposal> {
  const ranked = await completedQualifiers(input.eventId);
  const chosen = ranked.slice(0, FINALIST_COUNT);
  if (chosen.length === 0) throw new AppError(409, 'NO_FINALISTS', 'Nadie ha terminado la clasificatoria.');
  const questionsReady = await questionsAreValid(input.eventId);
  await prisma.$transaction(async (tx) => {
    const round = await ensureRound(tx, input.eventId);
    await lockRound(tx, input.eventId);
    const current = await tx.finalRound.findUniqueOrThrow({
      where: { id: round.id },
      include: { participants: true },
    });
    if (STARTED.includes(current.status) || current.status === 'WAITING') {
      throw new AppError(409, 'FINALISTS_FROZEN', 'La lista de finalistas ya no se puede cambiar.');
    }
    if (current.participants.length > 0) {
      throw new AppError(409, 'FINALISTS_FROZEN', 'La lista de finalistas ya está confirmada.');
    }
    const now = currentClock().now();
    await tx.finalParticipant.createMany({
      data: chosen.map((row, index) => ({
        finalRoundId: current.id,
        participantId: row.participantId,
        qualifyingRank: index + 1,
        confirmedAt: now,
      })),
    });
    await tx.finalRound.update({
      where: { id: current.id },
      data: { status: questionsReady ? 'READY' : 'NOT_READY', version: { increment: 1 } },
    });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'FINALISTS_CONFIRMED',
      entityType: 'FinalParticipant',
      entityId: current.id,
      ip: input.ip,
      metadata: { count: chosen.length },
    });
  });
  await publish(input.eventId);
  return proposeFinalists(input.eventId);
}

export async function prepareFinal(input: {
  eventId: string;
  questionTimeMs: number;
  actorId: string;
  ip: string;
}): Promise<FinalAdminView> {
  assertQuestionTime(input.questionTimeMs);
  const prepared = await prisma.$transaction(async (tx) => {
    await ensureRound(tx, input.eventId);
    const roundId = await lockRound(tx, input.eventId);
    if (!roundId) throw new AppError(409, 'NOT_READY', 'La final no está preparada.');
    const round = await tx.finalRound.findUniqueOrThrow({
      where: { id: roundId },
      include: { participants: true },
    });
    if (round.status === 'WAITING' || STARTED.includes(round.status)) return false;
    if (round.participants.length === 0) throw new AppError(409, 'NO_FINALISTS', 'Confirma los finalistas antes de preparar.');
    const questions = await loadValidQuestions(tx, input.eventId);
    await tx.finalQuestion.deleteMany({ where: { finalRoundId: round.id } });
    for (const [position, question] of questions.entries()) {
      await tx.finalQuestion.create({
        data: {
          finalRoundId: round.id,
          originalQuestionId: question.id,
          position,
          correctOptionId: question.correctOptionId,
          category: question.category,
          translations: {
            create: question.translations.map((item) => ({
              language: item.language,
              text: item.text,
              optionA: item.optionA,
              optionB: item.optionB,
              optionC: item.optionC,
            })),
          },
        },
      });
    }
    const now = currentClock().now();
    await tx.finalRound.update({
      where: { id: round.id },
      data: {
        status: 'WAITING',
        configuredQuestionTimeMs: input.questionTimeMs,
        preparedAt: now,
        currentQuestionIndex: -1,
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'FINAL_PREPARED',
      entityType: 'FinalRound',
      entityId: round.id,
      ip: input.ip,
      metadata: { questions: questions.length, questionTimeMs: input.questionTimeMs },
    });
    return true;
  });
  if (prepared) await publish(input.eventId);
  return adminView(input.eventId);
}

export async function startFinal(input: { eventId: string; actorId: string; ip: string }): Promise<FinalAdminView> {
  const changed = await prisma.$transaction(async (tx) => {
    const roundId = await lockRound(tx, input.eventId);
    if (!roundId) throw new AppError(409, 'NOT_READY', 'La final no está preparada.');
    await applyDue(tx, roundId);
    const round = await tx.finalRound.findUniqueOrThrow({ where: { id: roundId }, include: { questions: true, event: true } });
    if (STARTED.includes(round.status)) return false;
    if (round.status !== 'WAITING') throw new AppError(409, 'NOT_READY', 'Prepara la final antes de iniciarla.');
    if (round.event.status !== 'QUALIFYING_CLOSED' && round.event.status !== 'FINAL_ACTIVE') {
      throw new AppError(409, 'QUALIFYING_OPEN', 'Cierra la clasificatoria antes de iniciar la final.');
    }
    if (round.questions.length !== FINAL_QUESTION_COUNT) {
      throw new AppError(409, 'QUESTIONS_INVALID', 'La final necesita 10 preguntas congeladas.');
    }
    const now = currentClock().now();
    await tx.finalRound.update({
      where: { id: round.id },
      data: {
        status: 'COUNTDOWN',
        countdownStartsAt: now,
        countdownEndsAt: new Date(now.getTime() + FINAL_COUNTDOWN_MS),
        version: { increment: 1 },
      },
    });
    if (round.event.status !== 'FINAL_ACTIVE') {
      await tx.event.update({ where: { id: round.eventId }, data: { status: 'FINAL_ACTIVE' } });
    }
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'FINAL_STARTED',
      entityType: 'FinalRound',
      entityId: round.id,
      ip: input.ip,
    });
    return true;
  });
  if (changed) await publish(input.eventId);
  return adminView(input.eventId);
}

export async function showFinalResults(input: { eventId: string; actorId: string; ip: string }): Promise<FinalAdminView> {
  const changed = await prisma.$transaction(async (tx) => {
    const roundId = await lockRound(tx, input.eventId);
    if (!roundId) throw new AppError(409, 'NOT_READY', 'La final no está preparada.');
    await applyDue(tx, roundId);
    const round = await tx.finalRound.findUniqueOrThrow({ where: { id: roundId } });
    if (round.status === 'BETWEEN_QUESTIONS' || round.status === 'COMPLETED' || round.status === 'QUESTION_CLOSED') {
      if (round.status === 'QUESTION_CLOSED') {
        await tx.finalRound.update({
          where: { id: round.id },
          data: { status: 'BETWEEN_QUESTIONS', version: { increment: 1 } },
        });
        return true;
      }
      return false;
    }
    if (round.status === 'QUESTION_ACTIVE') throw new AppError(409, 'QUESTION_OPEN', 'La pregunta sigue abierta.');
    throw new AppError(409, 'FINAL_NOT_READY', 'Todavía no hay resultados que mostrar.');
  });
  if (changed) {
    await prisma.$transaction(async (tx) => {
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'FINAL_RESULTS_SHOWN',
        entityType: 'FinalRound',
        entityId: input.eventId,
        ip: input.ip,
      });
    });
    await publish(input.eventId);
  }
  return adminView(input.eventId);
}

export async function nextFinalQuestion(input: { eventId: string; actorId: string; ip: string }): Promise<FinalAdminView> {
  const changed = await prisma.$transaction(async (tx) => {
    const roundId = await lockRound(tx, input.eventId);
    if (!roundId) throw new AppError(409, 'NOT_READY', 'La final no está preparada.');
    await applyDue(tx, roundId);
    const round = await tx.finalRound.findUniqueOrThrow({
      where: { id: roundId },
      include: { questions: { orderBy: { position: 'asc' } } },
    });
    if (round.status === 'QUESTION_ACTIVE' || round.status === 'COUNTDOWN') {
      throw new AppError(409, 'QUESTION_OPEN', 'La pregunta actual sigue abierta.');
    }
    if (round.status !== 'QUESTION_CLOSED' && round.status !== 'BETWEEN_QUESTIONS') {
      throw new AppError(409, 'FINAL_NOT_READY', 'No hay una pregunta cerrada.');
    }
    if (round.currentQuestionIndex >= FINAL_QUESTION_COUNT - 1) {
      throw new AppError(409, 'LAST_QUESTION', 'La última pregunta ya está cerrada.');
    }
    const next = round.questions.find((item) => item.position === round.currentQuestionIndex + 1);
    if (!next || next.openedAt) throw new AppError(409, 'QUESTION_OPEN', 'Esa pregunta ya se abrió.');
    const now = currentClock().now();
    await openQuestion(tx, round.id, next.id, next.position, now, round.configuredQuestionTimeMs, round.startedAt);
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'FINAL_NEXT_QUESTION',
      entityType: 'FinalQuestion',
      entityId: next.id,
      ip: input.ip,
      metadata: { position: next.position + 1 },
    });
    return true;
  });
  if (changed) await publish(input.eventId);
  return adminView(input.eventId);
}

export async function finishFinal(input: { eventId: string; actorId: string; ip: string }): Promise<FinalAdminView> {
  const changed = await prisma.$transaction(async (tx) => {
    const roundId = await lockRound(tx, input.eventId);
    if (!roundId) throw new AppError(409, 'NOT_READY', 'La final no está preparada.');
    await applyDue(tx, roundId);
    const round = await reload(tx, roundId);
    if (round.status === 'COMPLETED') return false;
    const closed = round.questions.filter((item) => item.closedAt).length;
    if (closed !== FINAL_QUESTION_COUNT || (round.status !== 'QUESTION_CLOSED' && round.status !== 'BETWEEN_QUESTIONS')) {
      throw new AppError(409, 'FINAL_NOT_FINISHED', 'La final todavía no ha cerrado las 10 preguntas.');
    }
    const scores = scoreRound(round);
    const now = currentClock().now();
    await tx.finalResult.createMany({
      data: scores.map((row) => ({
        finalRoundId: round.id,
        participantId: row.participantId,
        correctAnswers: row.correctAnswers,
        totalResponseTimeMs: row.totalResponseTimeMs,
        position: row.position,
        sortIndex: row.sortIndex,
        completedAt: now,
      })),
    });
    await tx.finalRound.update({
      where: { id: round.id },
      data: { status: 'COMPLETED', finishedAt: now, version: { increment: 1 } },
    });
    await tx.event.update({ where: { id: round.eventId }, data: { status: 'COMPLETED' } });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'FINAL_FINISHED',
      entityType: 'FinalRound',
      entityId: round.id,
      ip: input.ip,
    });
    return true;
  });
  if (changed) await publish(input.eventId);
  return adminView(input.eventId);
}

export async function answerFinal(input: {
  participantId: string;
  finalQuestionId: string;
  optionId: FinalOptionId;
}): Promise<FinalPlayerView> {
  const participant = await prisma.participant.findUniqueOrThrow({ where: { id: input.participantId } });
  try {
    await prisma.$transaction(async (tx) => {
      const roundId = await lockRound(tx, participant.eventId);
      if (!roundId) throw new AppError(403, 'NOT_A_FINALIST', 'No estás en la final.');
      await applyDue(tx, roundId);
      const round = await reload(tx, roundId);
      const entry = round.participants.find((item) => item.participantId === input.participantId);
      if (!entry) throw new AppError(403, 'NOT_A_FINALIST', 'No estás en la final.');
      if (round.status !== 'QUESTION_ACTIVE') throw new AppError(409, 'QUESTION_CLOSED', 'Esta pregunta no acepta respuestas.');
      const question = round.questions.find((item) => item.position === round.currentQuestionIndex);
      if (!question || question.id !== input.finalQuestionId) {
        throw new AppError(409, 'WRONG_QUESTION', 'Esa pregunta no está abierta.');
      }
      const now = currentClock().now();
      if (!question.openedAt || !question.closesAt || now.getTime() > question.closesAt.getTime()) {
        throw new AppError(409, 'TOO_LATE', 'La respuesta ha llegado fuera del tiempo oficial.');
      }
      const responseTimeMs = Math.min(
        round.configuredQuestionTimeMs,
        Math.max(0, now.getTime() - question.openedAt.getTime()),
      );
      await tx.finalAnswer.create({
        data: {
          finalQuestionId: question.id,
          participantId: input.participantId,
          selectedOptionId: input.optionId,
          isCorrect: input.optionId === question.correctOptionId,
          responseTimeMs,
          answeredAt: now,
        },
      });
      await tx.finalRound.update({ where: { id: round.id }, data: { version: { increment: 1 } } });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'ALREADY_ANSWERED', 'Esta pregunta ya tiene respuesta.');
    throw error;
  }
  await publish(participant.eventId);
  return readPlayerFinal(input.participantId);
}

export async function readPublicFinal(eventId?: string): Promise<FinalSnapshot> {
  const event = eventId ? await prisma.event.findUniqueOrThrow({ where: { id: eventId } }) : await getCurrentEvent();
  await reconcileEvent(event.id);
  return publicSnapshot(event.id);
}

export async function readPlayerFinal(participantId: string): Promise<FinalPlayerView> {
  const participant = await prisma.participant.findUniqueOrThrow({
    where: { id: participantId },
    include: { session: true },
  });
  if (!participant.session || participant.session.status !== 'COMPLETED') {
    return { eligible: false, reason: 'QUALIFYING_INCOMPLETE', registeredAnswer: false, yourOptionId: null, yourCorrect: null, scoreCorrect: 0, scoreTimeMs: 0, snapshot: null };
  }
  await reconcileEvent(participant.eventId);
  const round = await prisma.finalRound.findUnique({ where: { eventId: participant.eventId }, include: roundInclude });
  if (!round || round.participants.length === 0) {
    return { eligible: false, reason: 'NOT_CONFIRMED', registeredAnswer: false, yourOptionId: null, yourCorrect: null, scoreCorrect: 0, scoreTimeMs: 0, snapshot: null };
  }
  if (!round.participants.some((item) => item.participantId === participantId)) {
    return { eligible: false, reason: 'NOT_SELECTED', registeredAnswer: false, yourOptionId: null, yourCorrect: null, scoreCorrect: 0, scoreTimeMs: 0, snapshot: null };
  }
  return toPlayer(round, participantId);
}

export async function readAdminFinal(eventId: string): Promise<FinalAdminView> {
  await reconcileEvent(eventId);
  return adminView(eventId);
}

export async function reconcileActiveFinals(): Promise<void> {
  const rounds = await prisma.finalRound.findMany({
    where: { status: { in: ['COUNTDOWN', 'QUESTION_ACTIVE'] } },
    select: { eventId: true },
  });
  for (const round of rounds) await reconcileEvent(round.eventId);
}

export async function resetEntireGame(input: { eventId: string; actorId: string; ip: string }): Promise<void> {
  const existing = await prisma.event.findUnique({ where: { id: input.eventId }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'No existe ese evento.');
  await prisma.$transaction(
    async (tx) => {
      const roundId = await lockRound(tx, input.eventId);
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${input.eventId} FOR UPDATE`;
      const removed = await tx.participant.deleteMany({ where: { eventId: input.eventId } });
      if (roundId) {
        await tx.finalQuestion.deleteMany({ where: { finalRoundId: roundId } });
        await tx.finalRound.update({
          where: { id: roundId },
          data: {
            status: 'NOT_READY',
            currentQuestionIndex: -1,
            countdownStartsAt: null,
            countdownEndsAt: null,
            startedAt: null,
            finishedAt: null,
            preparedAt: null,
            version: { increment: 1 },
          },
        });
      }
      await tx.event.update({ where: { id: input.eventId }, data: { status: 'REGISTRATION_OPEN' } });
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'GAME_RESET',
        entityType: 'Event',
        entityId: input.eventId,
        ip: input.ip,
        metadata: { participantsRemoved: removed.count },
      });
    },
    { timeout: 30_000 },
  );
  scheduleRankingRefresh(input.eventId);
  await publish(input.eventId);
}

export async function resetFinalKeepParticipants(input: { eventId: string; actorId: string; ip: string }): Promise<FinalAdminView> {
  const existing = await prisma.event.findUnique({ where: { id: input.eventId }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'No existe ese evento.');
  await prisma.$transaction(
    async (tx) => {
      const roundId = await lockRound(tx, input.eventId);
      const rows = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT status::text AS status FROM "Event" WHERE id = ${input.eventId} FOR UPDATE
      `;
      const eventStatus = rows[0]?.status;
      if (!eventStatus) throw new AppError(404, 'NOT_FOUND', 'No existe ese evento.');
      if (roundId) {
        await tx.finalResult.deleteMany({ where: { finalRoundId: roundId } });
        await tx.finalAnswer.deleteMany({ where: { finalQuestion: { finalRoundId: roundId } } });
        await tx.finalQuestion.updateMany({
          where: { finalRoundId: roundId },
          data: { openedAt: null, closesAt: null, closedAt: null },
        });
        const [finalists, questions] = await Promise.all([
          tx.finalParticipant.count({ where: { finalRoundId: roundId } }),
          tx.finalQuestion.count({ where: { finalRoundId: roundId } }),
        ]);
        const status: FinalStatus =
          finalists > 0 && questions === FINAL_QUESTION_COUNT ? 'WAITING' : finalists > 0 ? 'READY' : 'NOT_READY';
        await tx.finalRound.update({
          where: { id: roundId },
          data: {
            status,
            currentQuestionIndex: -1,
            countdownStartsAt: null,
            countdownEndsAt: null,
            startedAt: null,
            finishedAt: null,
            preparedAt: status === 'WAITING' ? undefined : null,
            version: { increment: 1 },
          },
        });
      }
      if (eventStatus === 'FINAL_ACTIVE' || eventStatus === 'COMPLETED') {
        await tx.event.update({ where: { id: input.eventId }, data: { status: 'QUALIFYING_CLOSED' } });
      }
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'FINAL_RESET',
        entityType: 'FinalRound',
        entityId: roundId,
        ip: input.ip,
      });
    },
    { timeout: 30_000 },
  );
  scheduleRankingRefresh(input.eventId);
  await publish(input.eventId);
  return adminView(input.eventId);
}

export async function syncFinalAfterParticipantDeleted(eventId: string): Promise<void> {
  const round = await prisma.finalRound.findUnique({
    where: { eventId },
    include: { _count: { select: { participants: true } } },
  });
  if (!round) return;
  const open = !STARTED.includes(round.status);
  await prisma.finalRound.update({
    where: { id: round.id },
    data: {
      ...(open && round._count.participants === 0 ? { status: 'NOT_READY', currentQuestionIndex: -1 } : {}),
      version: { increment: 1 },
    },
  });
  await publish(eventId);
}

export async function finalistParticipantId(eventId: string, participantId: string): Promise<boolean> {
  const row = await prisma.finalParticipant.findFirst({
    where: { participantId, finalRound: { eventId } },
    select: { id: true },
  });
  return Boolean(row);
}

async function reconcileEvent(eventId: string): Promise<void> {
  const changed = await prisma.$transaction(async (tx) => {
    const roundId = await lockRound(tx, eventId);
    if (!roundId) return false;
    return applyDue(tx, roundId);
  });
  if (changed) await publish(eventId);
}

async function publish(eventId: string): Promise<void> {
  emitFinal(await publicSnapshot(eventId));
}

async function publicSnapshot(eventId: string): Promise<FinalSnapshot> {
  const round = await prisma.finalRound.findUnique({ where: { eventId }, include: roundInclude });
  if (!round) {
    const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    return emptySnapshot(event.id, event.name);
  }
  return toSnapshot(round);
}

async function adminView(eventId: string): Promise<FinalAdminView> {
  const round = await prisma.finalRound.findUnique({ where: { eventId }, include: roundInclude });
  const snapshot = round ? toSnapshot(round) : emptySnapshot(eventId, (await getCurrentEvent()).name);
  const now = currentClock().now();
  const connected = connectedFinalistIds();
  const people = round?.participants ?? [];
  const question = round?.questions.find((item) => item.position === round.currentQuestionIndex) ?? null;
  const received = question?.answers.filter((item) => item.answeredAt).length ?? 0;
  return {
    snapshot,
    connectedNicknames: people.filter((item) => connected.has(item.participantId)).map((item) => item.participant.nickname),
    disconnectedNicknames: people.filter((item) => !connected.has(item.participantId)).map((item) => item.participant.nickname),
    pendingAnswers: round?.status === 'QUESTION_ACTIVE' ? Math.max(0, people.length - received) : 0,
    controls: {
      prepare: !round || round.status === 'NOT_READY' || round.status === 'READY',
      start: round?.status === 'WAITING',
      showResults: round?.status === 'QUESTION_CLOSED' || (round?.status === 'QUESTION_ACTIVE' && Boolean(question?.closesAt && question.closesAt <= now)),
      next: Boolean(round && (round.status === 'QUESTION_CLOSED' || round.status === 'BETWEEN_QUESTIONS') && round.currentQuestionIndex < FINAL_QUESTION_COUNT - 1),
      finish: Boolean(round && (round.status === 'QUESTION_CLOSED' || round.status === 'BETWEEN_QUESTIONS') && round.currentQuestionIndex === FINAL_QUESTION_COUNT - 1),
    },
  };
}

function toPlayer(round: LoadedRound, participantId: string): FinalPlayerView {
  const snapshot = toSnapshot(round);
  const question = round.questions.find((item) => item.position === round.currentQuestionIndex) ?? null;
  const answer = question?.answers.find((item) => item.participantId === participantId) ?? null;
  const closed = question?.closedAt != null;
  const personal = scoreRound(round).find((item) => item.participantId === participantId);
  return {
    eligible: true,
    reason: null,
    registeredAnswer: Boolean(answer?.answeredAt),
    yourOptionId: (answer?.selectedOptionId as FinalOptionId | null) ?? null,
    yourCorrect: closed && answer ? answer.isCorrect : null,
    scoreCorrect: personal?.correctAnswers ?? 0,
    scoreTimeMs: personal?.totalResponseTimeMs ?? 0,
    snapshot,
  };
}

function toSnapshot(round: LoadedRound): FinalSnapshot {
  const question = round.questions.find((item) => item.position === round.currentQuestionIndex) ?? null;
  const showQuestion = question && (round.status === 'QUESTION_ACTIVE' || round.status === 'QUESTION_CLOSED' || round.status === 'BETWEEN_QUESTIONS');
  const ranking = round.questions.some((item) => item.closedAt) ? rankingRows(round) : null;
  return {
    eventId: round.eventId,
    eventName: round.event.name,
    status: round.status,
    questionTimeMs: round.configuredQuestionTimeMs,
    serverNow: currentClock().now().toISOString(),
    version: round.version,
    instanceId,
    countdownStartsAt: round.countdownStartsAt?.toISOString() ?? null,
    countdownEndsAt: round.countdownEndsAt?.toISOString() ?? null,
    finalists: round.participants.map((item) => ({
      nickname: item.participant.nickname,
      departmentId: item.participant.department.slug,
      departmentName: item.participant.department.name,
    })),
    question: showQuestion && question ? toQuestion(round, question) : null,
    ranking,
    outcome: round.status === 'COMPLETED' ? outcomeOf(rankingRows(round)) : null,
  };
}

function toQuestion(round: LoadedRound, question: LoadedRound['questions'][number]): FinalQuestionView {
  const closed = question.closedAt != null;
  const counts = { a: 0, b: 0, c: 0, unanswered: 0 };
  for (const answer of question.answers) {
    if (!answer.selectedOptionId) counts.unanswered += 1;
    else if (answer.selectedOptionId === 'a' || answer.selectedOptionId === 'b' || answer.selectedOptionId === 'c') {
      counts[answer.selectedOptionId] += 1;
    }
  }
  const translations = { es: blankTranslation(), ca: blankTranslation(), en: blankTranslation() };
  for (const item of question.translations) {
    translations[item.language] = {
      text: item.text,
      options: [
        { id: 'a', text: item.optionA },
        { id: 'b', text: item.optionB },
        { id: 'c', text: item.optionC },
      ],
    };
  }
  return {
    id: question.id,
    position: question.position + 1,
    total: FINAL_QUESTION_COUNT,
    openedAt: question.openedAt?.toISOString() ?? null,
    closesAt: question.closesAt?.toISOString() ?? null,
    closedAt: question.closedAt?.toISOString() ?? null,
    answersReceived: question.answers.filter((item) => item.answeredAt).length,
    answersExpected: round.participants.length,
    translations,
    correctOptionId: closed ? (question.correctOptionId as FinalOptionId) : null,
    optionCounts: closed ? counts : null,
  };
}

function rankingRows(round: LoadedRound): FinalRankingRow[] {
  if (round.status === 'COMPLETED' && round.results.length > 0) {
    const firsts = round.results.filter((item) => item.position === 1).length;
    return round.results.map((item) => ({
      position: item.position,
      nickname: item.participant.nickname,
      departmentId: item.participant.department.slug,
      departmentName: item.participant.department.name,
      answeredCount: round.questions.filter((question) => question.closedAt && question.answers.some((answer) => answer.participantId === item.participantId && answer.answeredAt)).length,
      correctAnswers: item.correctAnswers,
      totalResponseTimeMs: item.totalResponseTimeMs,
      tiedForFirst: item.position === 1 && firsts > 1,
    }));
  }
  return scoreRound(round).map((row) => ({
    position: row.position,
    nickname: row.nickname,
    departmentId: row.departmentId,
    departmentName: row.departmentName,
    answeredCount: row.answeredCount,
    correctAnswers: row.correctAnswers,
    totalResponseTimeMs: row.totalResponseTimeMs,
    tiedForFirst: row.tiedForFirst,
  }));
}

interface ScoredFinalist {
  participantId: string;
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  totalResponseTimeMs: number;
  answeredCount: number;
  position: number;
  sortIndex: number;
  tiedForFirst: boolean;
}

function scoreRound(round: LoadedRound): ScoredFinalist[] {
  const closed = round.questions.filter((item) => item.closedAt);
  const rows = round.participants.map((entry) => {
    let correctAnswers = 0;
    let totalResponseTimeMs = 0;
    let answeredCount = 0;
    for (const question of closed) {
      const answer = question.answers.find((item) => item.participantId === entry.participantId);
      if (answer?.isCorrect) correctAnswers += 1;
      if (answer?.answeredAt) answeredCount += 1;
      totalResponseTimeMs += answer?.responseTimeMs ?? round.configuredQuestionTimeMs;
    }
    return {
      participantId: entry.participantId,
      nickname: entry.participant.nickname,
      departmentId: entry.participant.department.slug,
      departmentName: entry.participant.department.name,
      correctAnswers,
      totalResponseTimeMs,
      answeredCount,
    };
  });
  rows.sort((left, right) => {
    if (right.correctAnswers !== left.correctAnswers) return right.correctAnswers - left.correctAnswers;
    if (left.totalResponseTimeMs !== right.totalResponseTimeMs) return left.totalResponseTimeMs - right.totalResponseTimeMs;
    return left.participantId < right.participantId ? -1 : left.participantId > right.participantId ? 1 : 0;
  });
  let previousKey = '';
  let previousPosition = 0;
  const ranked = rows.map((row, index) => {
    const key = `${row.correctAnswers}:${row.totalResponseTimeMs}`;
    const position = key === previousKey ? previousPosition : index + 1;
    previousKey = key;
    previousPosition = position;
    return { ...row, position, sortIndex: index, tiedForFirst: false };
  });
  const firsts = ranked.filter((row) => row.position === 1).length;
  return ranked.map((row) => ({ ...row, tiedForFirst: row.position === 1 && firsts > 1 }));
}

function outcomeOf(rows: FinalRankingRow[]): FinalOutcome | null {
  const leaders = rows.filter((row) => row.position === 1);
  if (leaders.length === 0) return null;
  if (leaders.length > 1) return { kind: 'tie', nicknames: leaders.map((row) => row.nickname) };
  const winner = leaders[0];
  if (!winner) return null;
  return {
    kind: 'winner',
    nickname: winner.nickname,
    departmentName: winner.departmentName,
    correctAnswers: winner.correctAnswers,
    totalResponseTimeMs: winner.totalResponseTimeMs,
  };
}

async function applyDue(tx: Prisma.TransactionClient, roundId: string): Promise<boolean> {
  const round = await reload(tx, roundId);
  const now = currentClock().now();
  if (round.status === 'COUNTDOWN' && round.countdownEndsAt && now >= round.countdownEndsAt) {
    const first = round.questions.find((item) => item.position === 0);
    if (!first) throw new AppError(409, 'QUESTIONS_INVALID', 'Faltan las preguntas de la final.');
    if (!first.openedAt) {
      await openQuestion(tx, round.id, first.id, 0, round.countdownEndsAt, round.configuredQuestionTimeMs, round.countdownEndsAt);
    }
    const opened = await reload(tx, roundId);
    return closeIfDue(tx, opened, now) || true;
  }
  if (round.status === 'QUESTION_ACTIVE') return closeIfDue(tx, round, now);
  return false;
}

async function closeIfDue(tx: Prisma.TransactionClient, round: LoadedRound, now: Date): Promise<boolean> {
  const question = round.questions.find((item) => item.position === round.currentQuestionIndex);
  if (!question?.closesAt || question.closedAt || now < question.closesAt) return false;
  const answered = new Set(question.answers.map((item) => item.participantId));
  const missing = round.participants.filter((item) => !answered.has(item.participantId));
  if (missing.length > 0) {
    await tx.finalAnswer.createMany({
      data: missing.map((item) => ({
        finalQuestionId: question.id,
        participantId: item.participantId,
        selectedOptionId: null,
        isCorrect: false,
        responseTimeMs: round.configuredQuestionTimeMs,
        answeredAt: null,
      })),
    });
  }
  await tx.finalQuestion.update({ where: { id: question.id }, data: { closedAt: question.closesAt } });
  await tx.finalRound.update({
    where: { id: round.id },
    data: { status: 'QUESTION_CLOSED', version: { increment: 1 } },
  });
  return true;
}

async function openQuestion(
  tx: Prisma.TransactionClient,
  roundId: string,
  questionId: string,
  position: number,
  openedAt: Date,
  durationMs: number,
  startedAt: Date | null,
): Promise<void> {
  await tx.finalQuestion.update({
    where: { id: questionId },
    data: { openedAt, closesAt: new Date(openedAt.getTime() + durationMs) },
  });
  await tx.finalRound.update({
    where: { id: roundId },
    data: {
      status: 'QUESTION_ACTIVE',
      currentQuestionIndex: position,
      startedAt: startedAt ?? openedAt,
      version: { increment: 1 },
    },
  });
}

async function ensureRound(tx: Prisma.TransactionClient, eventId: string): Promise<{ id: string }> {
  const existing = await tx.finalRound.findUnique({ where: { eventId }, select: { id: true } });
  if (existing) return existing;
  return tx.finalRound.create({
    data: { eventId, configuredQuestionTimeMs: FINAL_QUESTION_TIME_MS },
    select: { id: true },
  });
}

async function lockRound(tx: Prisma.TransactionClient, eventId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "FinalRound" WHERE "eventId" = ${eventId} FOR UPDATE
  `;
  return rows[0]?.id ?? null;
}

function reload(tx: Prisma.TransactionClient, id: string): Promise<LoadedRound> {
  return tx.finalRound.findUniqueOrThrow({ where: { id }, include: roundInclude });
}

async function completedQualifiers(eventId: string) {
  const sessions = await prisma.gameSession.findMany({
    where: { eventId, status: 'COMPLETED', finishedAt: { not: null }, result: { isNot: null } },
    include: { participant: { include: { department: true } }, result: true },
  });
  return sessions
    .filter((session) => session.result && session.finishedAt)
    .map((session) => ({
      participantId: session.participantId,
      nickname: session.participant.nickname,
      departmentId: session.participant.department.slug,
      departmentName: session.participant.department.name,
      correctAnswers: session.result?.correctAnswers ?? 0,
      incorrectAnswers: session.result?.incorrectAnswers ?? 0,
      durationMs: session.result?.durationMs ?? 0,
      finishedAt: session.finishedAt ?? session.updatedAt,
    }))
    .sort(compareCompleted);
}

async function questionsAreValid(eventId: string): Promise<boolean> {
  try {
    await loadValidQuestions(prisma, eventId);
    return true;
  } catch {
    return false;
  }
}

async function loadValidQuestions(db: Prisma.TransactionClient | typeof prisma, eventId: string) {
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  if (event.numberOfFinalQuestions !== FINAL_QUESTION_COUNT) {
    throw new AppError(409, 'QUESTIONS_INVALID', 'La final tiene que tener exactamente 10 preguntas.');
  }
  const selection = await db.finalSelection.findMany({
    where: { eventId },
    orderBy: { position: 'asc' },
    include: { question: { include: { translations: true } } },
  });
  if (selection.length !== FINAL_QUESTION_COUNT) {
    throw new AppError(409, 'QUESTIONS_INVALID', 'Selecciona exactamente 10 preguntas.');
  }
  const ids = new Set<string>();
  for (const [index, row] of selection.entries()) {
    if (row.position !== index) throw new AppError(409, 'QUESTIONS_INVALID', 'El orden de las preguntas no es continuo.');
    if (ids.has(row.questionId)) throw new AppError(409, 'QUESTIONS_INVALID', 'Hay preguntas repetidas.');
    ids.add(row.questionId);
    const question = row.question;
    if (question.status !== 'published' || question.eventId !== eventId || !isPlayableQuestion(question)) {
      throw new AppError(409, 'QUESTIONS_INVALID', 'Hay una pregunta archivada, incompleta o sin publicar.');
    }
  }
  return selection.map((row) => row.question);
}

function assertQuestionTime(questionTimeMs: number): void {
  if (env.NODE_ENV !== 'test') {
    if (questionTimeMs !== FINAL_QUESTION_TIME_MS) {
      throw new AppError(400, 'VALIDATION', 'Cada pregunta de la final dura 30 segundos.', {
        questionTimeSeconds: 'fixed',
      });
    }
    return;
  }
  const min = FINAL_QUESTION_TIME_TEST_MIN_MS;
  if (!Number.isInteger(questionTimeMs) || questionTimeMs < min || questionTimeMs > FINAL_QUESTION_TIME_MAX_MS || questionTimeMs % 1000 !== 0) {
    throw new AppError(400, 'VALIDATION', 'El tiempo de cada pregunta tiene que estar entre 10 y 60 segundos.', {
      questionTimeSeconds: 'range',
    });
  }
}

function emptySnapshot(eventId: string, eventName: string): FinalSnapshot {
  return {
    eventId,
    eventName,
    status: 'NOT_READY',
    questionTimeMs: FINAL_QUESTION_TIME_MS,
    serverNow: currentClock().now().toISOString(),
    version: 0,
    instanceId,
    countdownStartsAt: null,
    countdownEndsAt: null,
    finalists: [],
    question: null,
    ranking: null,
    outcome: null,
  };
}

function blankTranslation() {
  return {
    text: '',
    options: [
      { id: 'a' as const, text: '' },
      { id: 'b' as const, text: '' },
      { id: 'c' as const, text: '' },
    ],
  };
}
