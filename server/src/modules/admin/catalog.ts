import type { Prisma } from '@prisma/client';
import { FINAL_QUESTION_COUNT, FINALIST_COUNT } from '../../../../shared/final.js';
import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError, isUniqueViolation } from '../../utils/errors.js';
import { generateRecoveryCode, hashRecoveryCode } from '../../utils/recoveryCode.js';
import { nicknameKey, normalizeNickname, validateNicknameShape } from '../../utils/nickname.js';
import { writeAudit } from './audit.js';
import { getCurrentEvent } from '../events/eventService.js';
import { scheduleRankingRefresh } from '../realtime/rankingPublisher.js';
import { assertFinalQuestionsEditable, syncFinalAfterParticipantDeleted } from '../final/finalService.js';

export function slugify(value: string): string {
  const slug = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'item';
}

export async function listCategories(eventId: string) {
  const rows = await prisma.category.findMany({
    where: { eventId },
    orderBy: { name: 'asc' },
    include: { _count: { select: { questions: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    isActive: row.isActive,
    isQualifyingPool: row.isQualifyingPool,
    questionCount: row._count.questions,
  }));
}

export async function createCategory(input: { eventId: string; name: string; actorId: string; ip: string }) {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 60) throw new AppError(400, 'VALIDATION', 'El nombre de la categoría no es válido.');
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.category.create({
        data: { eventId: input.eventId, name, slug: await uniqueSlug(tx, input.eventId, slugify(name)) },
      });
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'CATEGORY_CREATED',
        entityType: 'Category',
        entityId: row.id,
        ip: input.ip,
        metadata: { name: row.name },
      });
      return { id: row.id, name: row.name, slug: row.slug, isActive: row.isActive, questionCount: 0 };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'DUPLICATE', 'Esa categoría ya existe.');
    throw error;
  }
}

export async function updateCategory(input: {
  eventId: string;
  id: string;
  name?: string;
  isActive?: boolean;
  actorId: string;
  ip: string;
}) {
  const current = await prisma.category.findFirst({ where: { id: input.id, eventId: input.eventId } });
  if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe esa categoría.');
  const name = input.name?.trim() || current.name;
  return prisma.$transaction(async (tx) => {
    const row = await tx.category.update({
      where: { id: current.id },
      data: { name, ...(input.isActive === undefined ? {} : { isActive: input.isActive }) },
    });
    if (name !== current.name) {
      await tx.question.updateMany({ where: { categoryId: row.id }, data: { category: name } });
    }
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'CATEGORY_UPDATED',
      entityType: 'Category',
      entityId: row.id,
      ip: input.ip,
      metadata: { name: row.name, isActive: row.isActive },
    });
    const questionCount = await tx.question.count({ where: { categoryId: row.id } });
    return { id: row.id, name: row.name, slug: row.slug, isActive: row.isActive, questionCount };
  });
}

export async function listAdminDepartments(eventId: string) {
  const rows = await prisma.department.findMany({
    where: { eventId, slug: { not: 'cultura-general-icmab' } },
    orderBy: { name: 'asc' },
    include: { _count: { select: { participants: true } } },
  });
  return rows.map(toDepartment);
}

export async function createDepartment(input: {
  eventId: string;
  name: string;
  slug?: string;
  actorId: string;
  ip: string;
}) {
  const name = input.name.trim();
  const slug = slugify(input.slug?.trim() || name);
  if (name.length < 2) throw new AppError(400, 'VALIDATION', 'El nombre del departamento no es válido.');
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.department.create({
        data: { eventId: input.eventId, name, slug, isActive: true },
        include: { _count: { select: { participants: true } } },
      });
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'DEPARTMENT_CREATED',
        entityType: 'Department',
        entityId: row.id,
        ip: input.ip,
        metadata: { slug: row.slug },
      });
      return toDepartment(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'DUPLICATE', 'Ese código o nombre ya existe en el evento.');
    throw error;
  }
}

export async function updateDepartment(input: {
  eventId: string;
  id: string;
  name?: string;
  isActive?: boolean;
  actorId: string;
  ip: string;
}) {
  const current = await prisma.department.findFirst({ where: { id: input.id, eventId: input.eventId } });
  if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe ese departamento.');
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.department.update({
        where: { id: current.id },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
        },
        include: { _count: { select: { participants: true } } },
      });
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'DEPARTMENT_UPDATED',
        entityType: 'Department',
        entityId: row.id,
        ip: input.ip,
        metadata: { isActive: row.isActive, name: row.name },
      });
      return toDepartment(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'DUPLICATE', 'Ese nombre ya existe en el evento.');
    throw error;
  }
}

export async function listParticipants(query: {
  eventId: string;
  q?: string;
  departmentId?: string;
  status?: 'REGISTERED' | 'IN_PROGRESS' | 'COMPLETED';
  page: number;
  pageSize: number;
  sort: 'createdAt' | 'nickname' | 'correct';
  direction: 'asc' | 'desc';
}) {
  const department = query.departmentId
    ? await prisma.department.findFirst({
        where: { eventId: query.eventId, OR: [{ id: query.departmentId }, { slug: query.departmentId }] },
      })
    : null;
  const where: Prisma.ParticipantWhereInput = {
    eventId: query.eventId,
    ...(query.q
      ? {
          OR: [
            { nicknameNormalized: { contains: nicknameKey(query.q) } },
            { emailNormalized: { contains: query.q.trim().toLowerCase() } },
          ],
        }
      : {}),
    ...(department ? { departmentId: department.id } : {}),
    ...(query.status ? { session: { status: query.status } } : {}),
  };
  const orderBy: Prisma.ParticipantOrderByWithRelationInput =
    query.sort === 'nickname'
      ? { nickname: query.direction }
      : query.sort === 'correct'
        ? { session: { result: { correctAnswers: query.direction } } }
        : { createdAt: query.direction };
  const [total, rows] = await prisma.$transaction([
    prisma.participant.count({ where }),
    prisma.participant.findMany({
      where,
      include: participantInclude,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { items: rows.map(toParticipantListItem), page: query.page, pageSize: query.pageSize, total };
}

export async function getParticipant(eventId: string, id: string) {
  const row = await prisma.participant.findFirst({
    where: { id, eventId },
    include: {
      ...participantInclude,
      session: {
        include: {
          result: true,
          answers: { orderBy: { answeredAt: 'asc' } },
          questions: { orderBy: { position: 'asc' }, include: { translations: true } },
        },
      },
    },
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'No existe ese participante.');
  const answers = row.session?.answers.map((answer) => {
    const assigned = row.session?.questions.find((question) => question.questionId === answer.questionId);
    const translation = assigned?.translations.find((item) => item.language === row.language);
    return {
      questionId: answer.questionId,
      prompt: translation?.text ?? '',
      selectedOptionId: answer.selectedOptionId,
      isCorrect: answer.isCorrect,
      answeredAt: answer.answeredAt.toISOString(),
    };
  });
  return { ...toParticipantListItem(row), answers: answers ?? [] };
}

export async function correctParticipant(input: {
  eventId: string;
  id: string;
  nickname?: string;
  departmentId?: string;
  actorId: string;
  ip: string;
}) {
  const current = await prisma.participant.findFirst({ where: { id: input.id, eventId: input.eventId } });
  if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe ese participante.');
  let nickname = current.nickname;
  let nicknameNormalized = current.nicknameNormalized;
  if (input.nickname !== undefined) {
    const shape = validateNicknameShape(input.nickname);
    if (shape) throw new AppError(400, 'VALIDATION', 'Revisa el apodo.', { nickname: shape });
    nickname = normalizeNickname(input.nickname);
    nicknameNormalized = nicknameKey(nickname);
  }
  let departmentId = current.departmentId;
  if (input.departmentId) {
    const department = await prisma.department.findFirst({
      where: {
        eventId: input.eventId,
        isActive: true,
        OR: [{ id: input.departmentId }, { slug: input.departmentId }],
      },
    });
    if (!department) throw new AppError(400, 'VALIDATION', 'Elige un departamento activo.');
    departmentId = department.id;
  }
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.participant.update({
        where: { id: current.id },
        data: { nickname, nicknameNormalized, departmentId },
        include: participantInclude,
      });
      await writeAudit(tx, {
        adminUserId: input.actorId,
        eventId: input.eventId,
        action: 'PARTICIPANT_CORRECTED',
        entityType: 'Participant',
        entityId: row.id,
        ip: input.ip,
        metadata: {
          nicknameChanged: nicknameNormalized !== current.nicknameNormalized,
          departmentChanged: departmentId !== current.departmentId,
        },
      });
      return toParticipantListItem(row);
    });
    scheduleRankingRefresh(input.eventId);
    return updated;
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'NICKNAME_TAKEN', 'Ese apodo ya está usado.');
    throw error;
  }
}

export async function reissueRecoveryCode(input: { eventId: string; id: string; actorId: string; ip: string }) {
  const current = await prisma.participant.findFirst({
    where: { id: input.id, eventId: input.eventId },
    select: { id: true, nickname: true },
  });
  if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe ese participante.');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const recoveryCode = generateRecoveryCode();
    try {
      await prisma.$transaction(async (tx) => {
        await tx.participant.update({
          where: { id: current.id },
          data: { recoveryCodeHash: hashRecoveryCode(recoveryCode, env.RECOVERY_CODE_PEPPER) },
        });
        await writeAudit(tx, {
          adminUserId: input.actorId,
          eventId: input.eventId,
          action: 'RECOVERY_CODE_REISSUED',
          entityType: 'Participant',
          entityId: current.id,
          ip: input.ip,
          metadata: { nickname: current.nickname },
        });
      });
      return { recoveryCode };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new AppError(500, 'INTERNAL', 'No se pudo crear el código.');
}

export async function deleteParticipant(input: { eventId: string; id: string; actorId: string; ip: string }) {
  const current = await prisma.participant.findFirst({
    where: { id: input.id, eventId: input.eventId },
    select: { id: true, nickname: true },
  });
  if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe ese participante.');
  await prisma.$transaction(async (tx) => {
    await tx.participant.delete({ where: { id: current.id } });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'PARTICIPANT_DELETED',
      entityType: 'Participant',
      entityId: current.id,
      ip: input.ip,
      metadata: { nickname: current.nickname },
    });
  });
  await syncFinalAfterParticipantDeleted(input.eventId);
  scheduleRankingRefresh(input.eventId);
}

const TRANSITIONS: Record<string, string> = {
  DRAFT: 'REGISTRATION_OPEN',
  REGISTRATION_OPEN: 'QUALIFYING_ACTIVE',
  QUALIFYING_ACTIVE: 'QUALIFYING_CLOSED',
  QUALIFYING_CLOSED: 'QUALIFYING_ACTIVE',
};

export async function getEventAdmin(eventId: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'No existe ese evento.');
  return toEventAdmin(event);
}

export async function updateEventConfig(input: {
  eventId: string;
  actorId: string;
  ip: string;
  name?: string;
  description?: string;
  numberOfQuestions?: number;
  numberOfFinalQuestions?: number;
  numberOfFinalists?: number;
  languages?: string[];
}) {
  const event = await prisma.event.findUnique({ where: { id: input.eventId } });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'No existe ese evento.');
  if (
    (input.numberOfFinalists !== undefined && input.numberOfFinalists !== FINALIST_COUNT) ||
    (input.numberOfFinalQuestions !== undefined && input.numberOfFinalQuestions !== FINAL_QUESTION_COUNT)
  ) {
    throw new AppError(409, 'RULES_LOCKED', 'La final son los 20 mejores que han terminado y 10 preguntas de 30 segundos.');
  }
  const structural =
    (input.numberOfQuestions !== undefined && input.numberOfQuestions !== event.numberOfQuestions) ||
    (input.numberOfFinalQuestions !== undefined && input.numberOfFinalQuestions !== event.numberOfFinalQuestions);
  if (structural) {
    const started = await prisma.gameSession.count({
      where: { eventId: event.id, status: { in: ['IN_PROGRESS', 'COMPLETED'] } },
    });
    if (started > 0) {
      throw new AppError(409, 'RULES_LOCKED', 'No se puede cambiar el número de preguntas cuando ya hay partidas empezadas.');
    }
  }
  const languages = input.languages?.join(',') ?? event.languages;
  if (!/^(es|ca|en)(,(es|ca|en))*$/.test(languages) || new Set(languages.split(',')).size !== languages.split(',').length) {
    throw new AppError(400, 'VALIDATION', 'Los idiomas no son válidos.');
  }
  return prisma.$transaction(async (tx) => {
    const row = await tx.event.update({
      where: { id: event.id },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.numberOfQuestions !== undefined ? { numberOfQuestions: input.numberOfQuestions } : {}),
        ...(input.numberOfFinalQuestions !== undefined ? { numberOfFinalQuestions: input.numberOfFinalQuestions } : {}),
        ...(input.numberOfFinalists !== undefined ? { numberOfFinalists: input.numberOfFinalists } : {}),
        languages,
      },
    });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: event.id,
      action: 'EVENT_UPDATED',
      entityType: 'Event',
      entityId: event.id,
      ip: input.ip,
      metadata: { name: row.name, status: row.status },
    });
    return toEventAdmin(row);
  });
}

export async function transitionEvent(input: { eventId: string; to: string; actorId: string; ip: string }) {
  const updated = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string }[]>`
      SELECT status::text AS status FROM "Event" WHERE id = ${input.eventId} FOR UPDATE
    `;
    const current = rows[0]?.status;
    if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe ese evento.');
    if (TRANSITIONS[current] !== input.to) {
      throw new AppError(409, 'INVALID_TRANSITION', 'Ese cambio de estado no está permitido.');
    }
    const row = await tx.event.update({
      where: { id: input.eventId },
      data: { status: input.to as 'REGISTRATION_OPEN' | 'QUALIFYING_ACTIVE' | 'QUALIFYING_CLOSED' },
    });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: input.to === 'QUALIFYING_CLOSED' ? 'QUALIFYING_CLOSED' : 'EVENT_TRANSITION',
      entityType: 'Event',
      entityId: input.eventId,
      ip: input.ip,
      metadata: { from: current, to: input.to },
    });
    return toEventAdmin(row);
  });
  scheduleRankingRefresh(input.eventId);
  return updated;
}

export async function dashboard(eventId: string) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const [registered, playing, completed, questions, published, drafts, qualifying, finalQuestions] = await Promise.all([
    prisma.participant.count({ where: { eventId } }),
    prisma.gameSession.count({ where: { eventId, status: 'IN_PROGRESS' } }),
    prisma.gameSession.count({ where: { eventId, status: 'COMPLETED' } }),
    prisma.question.count({ where: { eventId } }),
    prisma.question.count({ where: { eventId, status: 'published' } }),
    prisma.question.count({ where: { eventId, status: 'draft' } }),
    prisma.question.count({ where: { eventId, phase: 'qualifying' } }),
    prisma.question.count({ where: { eventId, phase: 'final' } }),
  ]);
  return {
    event: toEventAdmin(event),
    participants: registered,
    playing,
    completed,
    questions,
    published,
    drafts,
    qualifying,
    finalQuestions,
  };
}

export async function listFinalSelection(eventId: string) {
  const rows = await prisma.finalSelection.findMany({
    where: { eventId },
    orderBy: { position: 'asc' },
    include: { question: { include: { translations: true } } },
  });
  return rows.map((row) => ({
    position: row.position,
    questionId: row.questionId,
    summary: row.question.translations.find((item) => item.language === 'es')?.text.slice(0, 120) ?? '',
    status: row.question.status,
  }));
}

export async function saveFinalSelection(input: { eventId: string; questionIds: string[]; actorId: string; ip: string }) {
  await assertFinalQuestionsEditable(input.eventId);
  const event = await prisma.event.findUniqueOrThrow({ where: { id: input.eventId } });
  if (input.questionIds.length > event.numberOfFinalQuestions) {
    throw new AppError(400, 'VALIDATION', 'Hay más preguntas de las previstas para la final.');
  }
  const unique = new Set(input.questionIds);
  if (unique.size !== input.questionIds.length) throw new AppError(400, 'VALIDATION', 'Hay preguntas repetidas.');
  const questions = await prisma.question.findMany({
    where: { eventId: input.eventId, id: { in: input.questionIds }, status: { not: 'archived' } },
  });
  if (questions.length !== input.questionIds.length) {
    throw new AppError(400, 'VALIDATION', 'Alguna pregunta no pertenece al evento o está archivada.');
  }
  await prisma.$transaction(async (tx) => {
    await tx.finalSelection.deleteMany({ where: { eventId: input.eventId } });
    if (input.questionIds.length > 0) {
      await tx.question.updateMany({
        where: { id: { in: input.questionIds } },
        data: { phase: 'final' },
      });
      await tx.finalSelection.createMany({
        data: input.questionIds.map((questionId, position) => ({
          eventId: input.eventId,
          questionId,
          position,
        })),
      });
    }
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'FINAL_SELECTION_UPDATED',
      entityType: 'FinalSelection',
      entityId: input.eventId,
      ip: input.ip,
      metadata: { count: input.questionIds.length },
    });
  });
  return listFinalSelection(input.eventId);
}

export async function listAudit(page: number, pageSize: number) {
  const [total, items] = await prisma.$transaction([
    prisma.adminAuditLog.count(),
    prisma.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { adminUser: { select: { username: true } } },
    }),
  ]);
  return {
    items: items.map((item) => ({
      id: item.id,
      action: item.action,
      entityType: item.entityType,
      entityId: item.entityId,
      username: item.adminUser?.username ?? null,
      eventId: item.eventId,
      createdAt: item.createdAt.toISOString(),
      metadata: item.metadata,
    })),
    page,
    pageSize,
    total,
  };
}

export async function currentEventId(): Promise<string> {
  return (await getCurrentEvent()).id;
}

const participantInclude = {
  department: true,
  session: { include: { result: true, answers: { select: { isCorrect: true } } } },
} satisfies Prisma.ParticipantInclude;

function toParticipantListItem(row: Prisma.ParticipantGetPayload<{ include: typeof participantInclude }>) {
  const correct = row.session?.result?.correctAnswers ?? row.session?.answers.filter((answer) => answer.isCorrect).length ?? 0;
  const answered = row.session?.answers.length ?? 0;
  const incorrect = row.session?.result?.incorrectAnswers ?? Math.max(0, answered - correct);
  return {
    id: row.id,
    nickname: row.nickname,
    email: row.email,
    departmentId: row.department.slug,
    departmentName: row.department.name,
    language: row.language,
    status: row.session?.status ?? 'REGISTERED',
    answered,
    correct,
    incorrect,
    durationMs: row.session?.result?.durationMs ?? null,
    startedAt: row.session?.startedAt?.toISOString() ?? null,
    finishedAt: row.session?.finishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toDepartment(row: {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  _count: { participants: number };
}) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    isActive: row.isActive,
    participantCount: row._count.participants,
  };
}

function toEventAdmin(event: {
  id: string;
  name: string;
  description: string;
  status: string;
  numberOfQuestions: number;
  numberOfFinalQuestions: number;
  numberOfFinalists: number;
  languages: string;
  createdAt: Date;
}) {
  return {
    id: event.id,
    name: event.name,
    description: event.description,
    status: event.status,
    numberOfQuestions: event.numberOfQuestions,
    numberOfFinalQuestions: event.numberOfFinalQuestions,
    numberOfFinalists: event.numberOfFinalists,
    languages: event.languages.split(','),
    createdAt: event.createdAt.toISOString(),
    nextStatus: TRANSITIONS[event.status] ?? null,
  };
}

async function uniqueSlug(tx: Prisma.TransactionClient, eventId: string, base: string): Promise<string> {
  let slug = base;
  let suffix = 2;
  while (await tx.category.findUnique({ where: { eventId_slug: { eventId, slug } } })) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return slug;
}
