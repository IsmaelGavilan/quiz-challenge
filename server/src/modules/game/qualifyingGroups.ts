import { FINAL_QUESTION_COUNT, FINALIST_COUNT } from '../../../../shared/final.js';
import { QUALIFYING_GROUPS, QUALIFYING_QUESTION_COUNT, REGISTRATION_GROUPS } from '../../../../shared/qualifying.js';
import { prisma } from '../../plugins/prisma.js';

/** Crea los cinco grupos de la clasificatoria y fija la partida en 15 preguntas. */
export async function ensureQualifyingGroups(eventId: string): Promise<void> {
  for (const group of QUALIFYING_GROUPS) {
    await prisma.category.upsert({
      where: { eventId_slug: { eventId, slug: group.slug } },
      update: { name: group.name, isActive: true, isQualifyingPool: true },
      create: {
        eventId,
        name: group.name,
        slug: group.slug,
        isActive: true,
        isQualifyingPool: true,
      },
    });
  }
  await prisma.category.updateMany({
    where: { eventId, isQualifyingPool: false },
    data: { isActive: false },
  });
  await prisma.event.update({
    where: { id: eventId },
    data: { numberOfQuestions: QUALIFYING_QUESTION_COUNT },
  });
  const slugs = REGISTRATION_GROUPS.map((group) => group.slug);
  for (const group of REGISTRATION_GROUPS) {
    await prisma.department.upsert({
      where: { eventId_slug: { eventId, slug: group.slug } },
      update: { name: group.name, isActive: true },
      create: { eventId, name: group.name, slug: group.slug, isActive: true },
    });
  }
  await prisma.department.updateMany({
    where: { eventId, slug: { notIn: slugs } },
    data: { isActive: false },
  });
}

/** La final son los 20 mejores que han terminado y 10 preguntas. */
export async function ensureFinalRules(eventId: string): Promise<void> {
  await prisma.event.update({
    where: { id: eventId },
    data: {
      numberOfFinalists: FINALIST_COUNT,
      numberOfFinalQuestions: FINAL_QUESTION_COUNT,
    },
  });
}
