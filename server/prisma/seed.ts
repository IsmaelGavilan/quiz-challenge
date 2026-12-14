import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient, type Difficulty, type Language, type QuestionStatus } from '@prisma/client';
import { FINAL_QUESTION_COUNT, FINALIST_COUNT } from '../../shared/final.ts';
import { QUALIFYING_GROUPS, QUALIFYING_QUESTION_COUNT, REGISTRATION_GROUPS } from '../../shared/qualifying.ts';
import { DEMO_QUESTIONS } from '../../src/data/demoQuestions.ts';

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (process.env.NODE_ENV !== 'test') {
  config({ path: resolve(serverRoot, '..', '.env') });
  config({ path: resolve(serverRoot, '.env'), override: true });
}

const prisma = new PrismaClient();
const EVENT_ID = 'event-demo-2026';

const DEPARTMENTS = [
  { id: 'it', name: 'IT' },
  { id: 'marketing', name: 'Marketing' },
  { id: 'sales', name: 'Ventas' },
  { id: 'finance', name: 'Finanzas' },
  { id: 'hr', name: 'Recursos Humanos' },
  { id: 'operations', name: 'Operaciones' },
  { id: 'management', name: 'Dirección' },
] as const;

async function main() {
  const existingEvent = await prisma.event.findUnique({ where: { id: EVENT_ID } });
  if (!existingEvent) {
    await prisma.event.create({
      data: {
        id: EVENT_ID,
        name: 'Quiz Challenge Demo',
        description: '',
        status: 'QUALIFYING_ACTIVE',
        numberOfQuestions: QUALIFYING_QUESTION_COUNT,
        numberOfFinalQuestions: FINAL_QUESTION_COUNT,
        numberOfFinalists: FINALIST_COUNT,
        languages: 'es,ca,en',
      },
    });
  }

  for (const department of DEPARTMENTS) {
    const found = await prisma.department.findUnique({
      where: { eventId_slug: { eventId: EVENT_ID, slug: department.id } },
    });
    if (!found) {
      await prisma.department.create({
        data: { eventId: EVENT_ID, slug: department.id, name: department.name, isActive: false },
      });
    }
  }
  for (const group of REGISTRATION_GROUPS) {
    await prisma.department.upsert({
      where: { eventId_slug: { eventId: EVENT_ID, slug: group.slug } },
      update: { name: group.name, isActive: true },
      create: { eventId: EVENT_ID, slug: group.slug, name: group.name, isActive: true },
    });
  }
  await prisma.department.updateMany({
    where: { eventId: EVENT_ID, slug: { notIn: REGISTRATION_GROUPS.map((group) => group.slug) } },
    data: { isActive: false },
  });

  await prisma.event.update({
    where: { id: EVENT_ID },
    data: { numberOfQuestions: QUALIFYING_QUESTION_COUNT },
  });
  for (const group of QUALIFYING_GROUPS) {
    await prisma.category.upsert({
      where: { eventId_slug: { eventId: EVENT_ID, slug: group.slug } },
      update: { name: group.name, isActive: true, isQualifyingPool: true },
      create: {
        eventId: EVENT_ID,
        name: group.name,
        slug: group.slug,
        isActive: true,
        isQualifyingPool: true,
      },
    });
  }

  for (const question of DEMO_QUESTIONS) {
    const category = await ensureCategory(question.category);
    const existing = await prisma.question.findUnique({ where: { id: question.id } });
    if (existing) continue;
    await prisma.question.create({
      data: {
        id: question.id,
        eventId: EVENT_ID,
        categoryId: category.id,
        category: category.name,
        difficulty: question.difficulty as Difficulty,
        status: question.status as QuestionStatus,
        phase: 'qualifying',
        correctOptionId: question.correctOptionId,
        translations: {
          create: (['es', 'ca', 'en'] as const).map((language) => {
            const translation = question.translations[language];
            const textOf = (id: 'a' | 'b' | 'c') => translation.options.find((option) => option.id === id)?.text ?? '';
            return {
              language: language as Language,
              text: translation.prompt,
              optionA: textOf('a'),
              optionB: textOf('b'),
              optionC: textOf('c'),
            };
          }),
        },
      },
    });
  }
}

async function ensureCategory(name: string) {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'general';
  const found = await prisma.category.findUnique({ where: { eventId_slug: { eventId: EVENT_ID, slug } } });
  if (found) return found;
  return prisma.category.create({ data: { eventId: EVENT_ID, name, slug, isActive: true } });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
