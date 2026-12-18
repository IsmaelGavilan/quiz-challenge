import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FINAL_QUESTION_COUNT, FINALIST_COUNT } from '../../../shared/final.js';
import { QUALIFYING_GROUPS, QUALIFYING_QUESTION_COUNT } from '../../../shared/qualifying.js';
import { ensureFinalRules, ensureQualifyingGroups } from '../modules/game/qualifyingGroups.js';
import { prisma } from '../plugins/prisma.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const dataDir = resolve(root, 'server/prisma/data');
const EVENT_ID = 'event-demo-2026';
const FINAL_IN_PROGRESS = new Set(['COUNTDOWN', 'QUESTION_ACTIVE', 'QUESTION_CLOSED', 'BETWEEN_QUESTIONS']);

const RETIRED_QUESTION_IDS = [
  'q-icmab-servicios-generales-12',
  'q-icmab-servicios-generales-13',
  'q-icmab-servicios-generales-15',
  'q-icmab-servicios-generales-29',
];

const FINAL_QUESTION_IDS = [
  'q-icmab-administracion-direccion-08',
  'q-icmab-administracion-direccion-28',
  'q-icmab-unidades-estrategicas-07',
  'q-icmab-unidades-estrategicas-12',
  'q-icmab-servicios-generales-03',
  'q-icmab-servicios-generales-14',
  'q-icmab-investigacion-03',
  'q-icmab-investigacion-07',
  'q-icmab-cultura-general-icmab-02',
  'q-icmab-cultura-general-icmab-05',
];

interface SourceQuestion {
  slug: string;
  n: number;
  lang: 'es' | 'ca';
  correct: 'a' | 'b' | 'c';
  text: string;
  options: [string, string, string];
}

interface Copy {
  t: string;
  a: string;
  b: string;
  c: string;
}

function tidy(value: string): string {
  return value
    .replace(/cada cada/g, 'cada')
    .replace(/cambio climatico/g, 'cambio climático')
    .replace(/Llamar por a cualquier/g, 'Llamar a cualquier')
    .replace(/aun disponibles/g, 'aún disponibles')
    .replace(/un anàlisis/g, 'una anàlisi')
    .replace(/\s+/g, ' ')
    .trim();
}

function load(): SourceQuestion[] {
  const source = JSON.parse(readFileSync(resolve(dataDir, 'department-questions.json'), 'utf8')) as SourceQuestion[];
  const bySlug = new Map<string, Copy[]>();
  for (const group of QUALIFYING_GROUPS) {
    const rows = JSON.parse(readFileSync(resolve(dataDir, 'i18n', `${group.slug}.json`), 'utf8')) as Array<Partial<Record<'es' | 'ca' | 'en', Copy>>>;
    const mine = source.filter((item) => item.slug === group.slug);
    if (rows.length !== mine.length) {
      throw new Error(`${group.slug}: ${rows.length} traducciones para ${mine.length} preguntas`);
    }
    bySlug.set(group.slug, rows as unknown as Copy[]);
    void bySlug;
  }
  return source.map((item) => ({
    ...item,
    text: tidy(item.text),
    options: item.options.map((option) => tidy(option)) as [string, string, string],
  }));
}

function copies(source: SourceQuestion, extra: Partial<Record<'es' | 'ca' | 'en', Copy>>) {
  const own: Copy = { t: source.text, a: source.options[0], b: source.options[1], c: source.options[2] };
  const languages = ['es', 'ca', 'en'] as const;
  return languages.map((language) => {
    const copy = language === source.lang ? own : extra[language];
    if (!copy || [copy.t, copy.a, copy.b, copy.c].some((value) => !value?.trim())) {
      throw new Error(`Falta la versión ${language} de ${source.slug} ${source.n}`);
    }
    return {
      language,
      text: copy.t.trim(),
      optionA: copy.a.trim(),
      optionB: copy.b.trim(),
      optionC: copy.c.trim(),
    };
  });
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  if (!databaseUrl.endsWith('/quiz_challenge') || databaseUrl.includes('quiz_challenge_test')) {
    throw new Error('Este cargador solo escribe en la base quiz_challenge.');
  }
  await prisma.event.upsert({
    where: { id: EVENT_ID },
    update: { name: 'quizmab' },
    create: {
      id: EVENT_ID,
      name: 'quizmab',
      description: '',
      status: 'REGISTRATION_OPEN',
      numberOfQuestions: QUALIFYING_QUESTION_COUNT,
      numberOfFinalQuestions: FINAL_QUESTION_COUNT,
      numberOfFinalists: FINALIST_COUNT,
      languages: 'es,ca,en',
    },
  });
  await ensureQualifyingGroups(EVENT_ID);
  await ensureFinalRules(EVENT_ID);
  const source = load();
  const extras = new Map<string, Array<Partial<Record<'es' | 'ca' | 'en', Copy>>>>();
  for (const group of QUALIFYING_GROUPS) {
    extras.set(group.slug, JSON.parse(readFileSync(resolve(dataDir, 'i18n', `${group.slug}.json`), 'utf8')));
  }
  const categories = await prisma.category.findMany({
    where: { eventId: EVENT_ID, slug: { in: QUALIFYING_GROUPS.map((group) => group.slug) } },
  });
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));

  let refreshed = false;
  const extraAt = new Map<string, number>();
  const orderedExtras = source.map((item) => {
    const index = extraAt.get(item.slug) ?? 0;
    extraAt.set(item.slug, index + 1);
    return extras.get(item.slug)?.[index];
  });
  await prisma.$transaction(async (tx) => {
    await tx.question.updateMany({
      where: { id: { in: [...RETIRED_QUESTION_IDS] } },
      data: { status: 'archived', phase: 'qualifying' },
    });
    const ids = source.map((item) => `q-icmab-${item.slug}-${String(item.n).padStart(2, '0')}`);
    const linked = await tx.sessionQuestion.count({ where: { questionId: { in: ids } } });
    const answered = await tx.playerAnswer.count({ where: { questionId: { in: ids } } });
    const snapshotted = await tx.finalQuestion.count({ where: { originalQuestionId: { in: ids } } });
    if (linked > 0 || answered > 0 || snapshotted > 0) {
      for (const [index, item] of source.entries()) {
        const id = `q-icmab-${item.slug}-${String(item.n).padStart(2, '0')}`;
        const extra = orderedExtras[index];
        if (!extra) throw new Error(`No encuentro el departamento ${item.slug} ${item.n}`);
        for (const copy of copies(item, extra)) {
          await tx.questionTranslation.update({
            where: { questionId_language: { questionId: id, language: copy.language } },
            data: { text: copy.text, optionA: copy.optionA, optionB: copy.optionB, optionC: copy.optionC },
          });
          await tx.finalQuestionTranslation.updateMany({
            where: { language: copy.language, finalQuestion: { originalQuestionId: id } },
            data: { text: copy.text, optionA: copy.optionA, optionB: copy.optionB, optionC: copy.optionC },
          });
        }
      }
      const round = await tx.finalRound.findUnique({
        where: { eventId: EVENT_ID },
        include: { questions: { select: { id: true } } },
      });
      const inProgress = round != null && FINAL_IN_PROGRESS.has(round.status);
      if (inProgress) {
        console.log('La final ya está en juego. Actualizo los textos y dejo la pregunta que ya está congelada.');
      } else {
        for (const item of source) {
          const id = `q-icmab-${item.slug}-${String(item.n).padStart(2, '0')}`;
          await tx.question.update({
            where: { id },
            data: {
              correctOptionId: item.correct,
              phase: FINAL_QUESTION_IDS.includes(id) ? 'final' : 'qualifying',
            },
          });
        }
        await tx.finalSelection.deleteMany({ where: { eventId: EVENT_ID } });
        await tx.finalSelection.createMany({
          data: FINAL_QUESTION_IDS.map((questionId, position) => ({ eventId: EVENT_ID, questionId, position })),
        });
        if (round && round.questions.length > 0) {
          await tx.finalQuestion.deleteMany({ where: { finalRoundId: round.id } });
          const frozen = await tx.question.findMany({
            where: { id: { in: [...FINAL_QUESTION_IDS] } },
            include: { translations: true },
          });
          const byId = new Map(frozen.map((question) => [question.id, question]));
          for (const [position, questionId] of FINAL_QUESTION_IDS.entries()) {
            const question = byId.get(questionId);
            if (!question) throw new Error(`No está la pregunta de la final ${questionId}`);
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
        }
      }
      refreshed = true;
      return;
    }
    const round = await tx.finalRound.findUnique({ where: { eventId: EVENT_ID } });
    if (round && round.status !== 'NOT_READY' && round.status !== 'READY') {
      throw new Error('La final ya está en marcha. No recargo las preguntas.');
    }
    await tx.finalSelection.deleteMany({ where: { eventId: EVENT_ID } });
    await tx.question.deleteMany({ where: { id: { in: ids } } });
    for (const [index, item] of source.entries()) {
      const category = categoryBySlug.get(item.slug);
      const group = QUALIFYING_GROUPS.find((entry) => entry.slug === item.slug);
      const extra = orderedExtras[index];
      if (!category || !group || !extra) throw new Error(`No encuentro el departamento ${item.slug} ${item.n}`);
      await tx.question.create({
        data: {
          id: `q-icmab-${item.slug}-${String(item.n).padStart(2, '0')}`,
          eventId: EVENT_ID,
          categoryId: category.id,
          category: group.name,
          difficulty: 'medium',
          status: 'published',
          phase: FINAL_QUESTION_IDS.includes(`q-icmab-${item.slug}-${String(item.n).padStart(2, '0')}`)
            ? 'final'
            : 'qualifying',
          correctOptionId: item.correct,
          translations: { create: copies(item, extra) },
        },
      });
    }
    await tx.finalSelection.createMany({
      data: FINAL_QUESTION_IDS.map((questionId, position) => ({
        eventId: EVENT_ID,
        questionId,
        position,
      })),
    });
  }, { timeout: 120_000 });
  if (refreshed) {
    console.log('Las partidas se quedan. He actualizado las preguntas y la selección de la final.');
    return;
  }
  console.log(`Final preparada con ${FINAL_QUESTION_IDS.length} preguntas.`);

  const counts = await prisma.question.groupBy({
    by: ['categoryId'],
    where: { eventId: EVENT_ID, status: 'published', phase: 'qualifying' },
    _count: true,
  });
  console.log(`Cargadas ${source.length} preguntas.`);
  for (const row of counts) {
    const category = categories.find((item) => item.id === row.categoryId);
    console.log(`${category?.slug ?? row.categoryId}: ${row._count}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
