import { beforeEach } from 'vitest';
import { QUALIFYING_GROUPS, QUALIFYING_QUESTION_COUNT } from '../../shared/qualifying.js';
import { prisma } from '../src/plugins/prisma.js';
import { ensureFinalRules, ensureQualifyingGroups } from '../src/modules/game/qualifyingGroups.js';
import { resetRankingPublisher } from '../src/modules/realtime/rankingPublisher.js';
import { resetFinalRuntime } from '../src/modules/final/finalService.js';
import { resetFinalPresence } from '../src/modules/final/finalPresence.js';

beforeEach(async () => {
  resetRankingPublisher();
  resetFinalRuntime();
  resetFinalPresence();
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "FinalAnswer",
      "FinalResult",
      "FinalQuestionTranslation",
      "FinalQuestion",
      "FinalParticipant",
      "FinalRound",
      "PlayerAnswer",
      "GameResult",
      "SessionQuestion",
      "BrowserSession",
      "GameSession",
      "RateLimitEvent",
      "Participant",
      "FinalSelection",
      "AdminAuditLog",
      "AdminSession",
      "AdminInvitation",
      "AdminUser"
    RESTART IDENTITY CASCADE
  `);
  await prisma.question.updateMany({ data: { status: 'published', phase: 'qualifying' } });
  await prisma.department.deleteMany({
    where: {
      OR: [
        { eventId: { not: 'event-demo-2026' } },
        {
          eventId: 'event-demo-2026',
          slug: {
            notIn: [
              'it',
              'marketing',
              'sales',
              'finance',
              'hr',
              'operations',
              'management',
              ...QUALIFYING_GROUPS.map((group) => group.slug),
            ],
          },
        },
      ],
    },
  });
  await prisma.category.deleteMany({ where: { eventId: { not: 'event-demo-2026' } } });
  await prisma.event.deleteMany({ where: { id: { not: 'event-demo-2026' } } });
  await prisma.department.updateMany({ data: { isActive: true } });
  await prisma.event.update({
    where: { id: 'event-demo-2026' },
    data: {
      name: 'Quiz Challenge Demo',
      status: 'QUALIFYING_ACTIVE',
      numberOfQuestions: QUALIFYING_QUESTION_COUNT,
      numberOfFinalQuestions: 10,
      numberOfFinalists: 20,
      languages: 'es,ca,en',
    },
  });
  await ensureQualifyingGroups('event-demo-2026');
  await ensureFinalRules('event-demo-2026');
  await assignQuestionsToPools();
});

async function assignQuestionsToPools(): Promise<void> {
  const pools = await prisma.category.findMany({
    where: { eventId: 'event-demo-2026', isQualifyingPool: true },
    orderBy: { slug: 'asc' },
  });
  const questions = await prisma.question.findMany({
    where: { eventId: 'event-demo-2026' },
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  for (let index = 0; index < pools.length; index += 1) {
    const pool = pools[index];
    if (!pool) continue;
    const ids = questions.filter((_, questionIndex) => questionIndex % pools.length === index).map((row) => row.id);
    if (ids.length === 0) continue;
    await prisma.question.updateMany({
      where: { id: { in: ids } },
      data: { categoryId: pool.id, category: pool.slug },
    });
  }
}
