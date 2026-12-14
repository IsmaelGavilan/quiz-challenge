import { randomBytes } from 'node:crypto';
import type { Difficulty, Language, Prisma, QuestionPhase, QuestionStatus } from '@prisma/client';
import { prisma } from '../../plugins/prisma.js';
import { AppError } from '../../utils/errors.js';
import { writeAudit } from './audit.js';

const LANGUAGES: Language[] = ['es', 'ca', 'en'];

export type TranslationInput = {
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
};

export type QuestionWrite = {
  categoryId: string;
  difficulty: Difficulty;
  phase: QuestionPhase;
  status?: QuestionStatus;
  correctOptionId: string;
  translations: Record<Language, TranslationInput>;
};

const questionInclude = {
  translations: true,
  categoryRef: true,
  sessionLinks: { select: { questionId: true }, take: 1 },
} satisfies Prisma.QuestionInclude;

export async function listQuestions(query: {
  eventId: string;
  q?: string;
  categoryId?: string;
  difficulty?: Difficulty;
  status?: QuestionStatus;
  phase?: QuestionPhase;
  page: number;
  pageSize: number;
  sort: 'updatedAt' | 'difficulty' | 'status' | 'phase';
  direction: 'asc' | 'desc';
}) {
  const where: Prisma.QuestionWhereInput = {
    eventId: query.eventId,
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.difficulty ? { difficulty: query.difficulty } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.phase ? { phase: query.phase } : {}),
    ...(query.q
      ? {
          translations: {
            some: { text: { contains: query.q, mode: 'insensitive' } },
          },
        }
      : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.question.count({ where }),
    prisma.question.findMany({
      where,
      include: questionInclude,
      orderBy: { [query.sort]: query.direction },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return {
    items: rows.map(toQuestionDto),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function getQuestion(eventId: string, id: string) {
  const row = await prisma.question.findFirst({ where: { id, eventId }, include: questionInclude });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'No existe esa pregunta.');
  return toQuestionDto(row);
}

export async function createQuestion(input: QuestionWrite & { eventId: string; actorId: string; ip: string }) {
  const category = await requireCategory(input.eventId, input.categoryId);
  if (input.status === 'published') assertPublishable(input.translations, input.correctOptionId);
  const id = `q-${randomBytes(8).toString('hex')}`;
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.question.create({
      data: {
        id,
        eventId: input.eventId,
        categoryId: category.id,
        category: category.name,
        difficulty: input.difficulty,
        phase: input.phase,
        status: input.status === 'published' ? 'published' : 'draft',
        correctOptionId: input.correctOptionId,
        translations: { create: translationRows(input.translations) },
      },
      include: questionInclude,
    });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'QUESTION_CREATED',
      entityType: 'Question',
      entityId: created.id,
      ip: input.ip,
      metadata: { status: created.status },
    });
    return created;
  });
  return toQuestionDto(row);
}

export async function updateQuestion(
  input: QuestionWrite & { eventId: string; id: string; actorId: string; ip: string },
) {
  const current = await prisma.question.findFirst({ where: { id: input.id, eventId: input.eventId } });
  if (!current) throw new AppError(404, 'NOT_FOUND', 'No existe esa pregunta.');
  if (current.status === 'archived') throw new AppError(409, 'ARCHIVED', 'Una pregunta archivada no se edita. Dúplicala.');
  const category = await requireCategory(input.eventId, input.categoryId);
  const nextStatus = input.status ?? current.status;
  if (nextStatus === 'published') assertPublishable(input.translations, input.correctOptionId);
  if (input.phase === 'qualifying') await assertNotSelectedForFinal(input.eventId, input.id);
  const row = await prisma.$transaction(async (tx) => {
    await tx.questionTranslation.deleteMany({ where: { questionId: input.id } });
    const updated = await tx.question.update({
      where: { id: input.id },
      data: {
        categoryId: category.id,
        category: category.name,
        difficulty: input.difficulty,
        phase: input.phase,
        status: nextStatus === 'archived' ? 'archived' : nextStatus,
        correctOptionId: input.correctOptionId,
        translations: { create: translationRows(input.translations) },
      },
      include: questionInclude,
    });
    await writeAudit(tx, {
      adminUserId: input.actorId,
      eventId: input.eventId,
      action: 'QUESTION_UPDATED',
      entityType: 'Question',
      entityId: updated.id,
      ip: input.ip,
      metadata: { status: updated.status, phase: updated.phase },
    });
    return updated;
  });
  return toQuestionDto(row);
}

export async function publishQuestion(eventId: string, id: string, actorId: string, ip: string) {
  const row = await prisma.question.findFirst({
    where: { id, eventId },
    include: { translations: true },
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'No existe esa pregunta.');
  const byLanguage = Object.fromEntries(row.translations.map((item) => [item.language, item]));
  const translations = {
    es: byLanguage.es,
    ca: byLanguage.ca,
    en: byLanguage.en,
  };
  assertPublishable(translations, row.correctOptionId);
  const updated = await prisma.$transaction(async (tx) => {
    const question = await tx.question.update({
      where: { id },
      data: { status: 'published' },
      include: questionInclude,
    });
    await writeAudit(tx, {
      adminUserId: actorId,
      eventId,
      action: 'QUESTION_PUBLISHED',
      entityType: 'Question',
      entityId: id,
      ip,
    });
    return question;
  });
  return toQuestionDto(updated);
}

export async function archiveQuestion(eventId: string, id: string, actorId: string, ip: string) {
  const row = await prisma.question.findFirst({ where: { id, eventId } });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'No existe esa pregunta.');
  const updated = await prisma.$transaction(async (tx) => {
    await tx.finalSelection.deleteMany({ where: { eventId, questionId: id } });
    const question = await tx.question.update({
      where: { id },
      data: { status: 'archived' },
      include: questionInclude,
    });
    await writeAudit(tx, {
      adminUserId: actorId,
      eventId,
      action: 'QUESTION_ARCHIVED',
      entityType: 'Question',
      entityId: id,
      ip,
    });
    return question;
  });
  return toQuestionDto(updated);
}

export async function duplicateQuestion(eventId: string, id: string, actorId: string, ip: string) {
  const row = await prisma.question.findFirst({ where: { id, eventId }, include: { translations: true } });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'No existe esa pregunta.');
  const copyId = `q-${randomBytes(8).toString('hex')}`;
  const created = await prisma.$transaction(async (tx) => {
    const question = await tx.question.create({
      data: {
        id: copyId,
        eventId,
        categoryId: row.categoryId,
        category: row.category,
        difficulty: row.difficulty,
        phase: row.phase,
        status: 'draft',
        correctOptionId: row.correctOptionId,
        translations: {
          create: row.translations.map((item) => ({
            language: item.language,
            text: item.text,
            optionA: item.optionA,
            optionB: item.optionB,
            optionC: item.optionC,
          })),
        },
      },
      include: questionInclude,
    });
    await writeAudit(tx, {
      adminUserId: actorId,
      eventId,
      action: 'QUESTION_DUPLICATED',
      entityType: 'Question',
      entityId: question.id,
      ip,
      metadata: { sourceId: id },
    });
    return question;
  });
  return toQuestionDto(created);
}

function toQuestionDto(row: Prisma.QuestionGetPayload<{ include: typeof questionInclude }>) {
  const byLanguage = Object.fromEntries(row.translations.map((item) => [item.language, item]));
  const complete = LANGUAGES.every((language) => isFilled(byLanguage[language]));
  const spanish = byLanguage.es?.text ?? row.translations[0]?.text ?? '';
  return {
    id: row.id,
    categoryId: row.categoryId,
    category: row.categoryRef?.name ?? row.category,
    categorySlug: row.categoryRef?.slug ?? row.category,
    difficulty: row.difficulty,
    phase: row.phase,
    status: row.status,
    correctOptionId: row.correctOptionId,
    updatedAt: row.updatedAt.toISOString(),
    summary: spanish.slice(0, 120),
    translationsComplete: complete,
    inUse: row.sessionLinks.length > 0,
    translations: Object.fromEntries(
      LANGUAGES.map((language) => [
        language,
        {
          text: byLanguage[language]?.text ?? '',
          optionA: byLanguage[language]?.optionA ?? '',
          optionB: byLanguage[language]?.optionB ?? '',
          optionC: byLanguage[language]?.optionC ?? '',
        },
      ]),
    ),
  };
}

function translationRows(translations: Record<Language, TranslationInput>) {
  return LANGUAGES.map((language) => ({
    language,
    text: translations[language]?.text ?? '',
    optionA: translations[language]?.optionA ?? '',
    optionB: translations[language]?.optionB ?? '',
    optionC: translations[language]?.optionC ?? '',
  }));
}

function assertPublishable(translations: Partial<Record<Language, TranslationInput>>, correctOptionId: string): void {
  if (correctOptionId !== 'a' && correctOptionId !== 'b' && correctOptionId !== 'c') {
    throw new AppError(400, 'INCOMPLETE_QUESTION', 'Elige una respuesta correcta A, B o C.');
  }
  const missing = LANGUAGES.some((language) => !isFilled(translations[language]));
  if (missing) throw new AppError(400, 'INCOMPLETE_QUESTION', 'Faltan enunciados u opciones en algún idioma.');
}

function isFilled(translation: TranslationInput | undefined): boolean {
  if (!translation) return false;
  return [translation.text, translation.optionA, translation.optionB, translation.optionC].every(
    (value) => value.trim().length > 0,
  );
}

async function requireCategory(eventId: string, categoryId: string) {
  const category = await prisma.category.findFirst({ where: { id: categoryId, eventId, isActive: true } });
  if (!category) throw new AppError(400, 'VALIDATION', 'Elige una categoría activa.');
  return category;
}

async function assertNotSelectedForFinal(eventId: string, questionId: string): Promise<void> {
  const selected = await prisma.finalSelection.findUnique({
    where: { eventId_questionId: { eventId, questionId } },
  });
  if (selected) {
    throw new AppError(409, 'FINAL_SELECTED', 'Quita la pregunta de la final antes de devolverla a la clasificatoria.');
  }
}
