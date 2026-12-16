import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/app/buildApp.js';
import { hashPassword } from '../src/modules/admin/passwords.js';
import { prisma } from '../src/plugins/prisma.js';

const EVENT = 'event-reset-spec';
const DEMO = 'event-demo-2026';
const PASSWORD = 'Correct-horse-battery';
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ logger: false });
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await app.close();
  await prisma.$disconnect();
});

function headers(cookie?: string) {
  return {
    'x-quiz-client': 'web',
    'content-type': 'application/json',
    ...(cookie ? { cookie: `qc_admin=${cookie}` } : {}),
  };
}

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers['set-cookie'];
  const line = Array.isArray(raw) ? raw.join(';') : typeof raw === 'string' ? raw : '';
  const match = line.match(/qc_admin=([^;]+)/);
  if (!match?.[1]) throw new Error('Falta la cookie de administración');
  return decodeURIComponent(match[1]);
}

async function login(username: string) {
  await prisma.adminUser.upsert({
    where: { usernameNormalized: username },
    update: { isActive: true, role: username.includes('super') ? 'SUPER_ADMIN' : 'ADMIN' },
    create: {
      username,
      usernameNormalized: username,
      passwordHash: await hashPassword(PASSWORD),
      role: username.includes('super') ? 'SUPER_ADMIN' : 'ADMIN',
      isActive: true,
    },
  });
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: headers(),
    payload: { username, password: PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return cookieFrom(response);
}

async function cleanup() {
  await prisma.finalRound.deleteMany({ where: { eventId: EVENT } });
  await prisma.participant.deleteMany({ where: { eventId: EVENT } });
  await prisma.department.deleteMany({ where: { eventId: EVENT } });
  await prisma.event.deleteMany({ where: { id: EVENT } });
}

test('reiniciar la final conserva a la gente y reiniciar el juego la borra', async () => {
  const superCookie = await login('reset-spec-super');
  const adminCookie = await login('reset-spec-admin');
  const bank = await prisma.question.findMany({ where: { eventId: DEMO }, orderBy: { id: 'asc' }, take: 10 });
  expect(bank.length).toBe(10);

  await prisma.event.create({
    data: {
      id: EVENT,
      name: 'Reset spec',
      status: 'COMPLETED',
      numberOfQuestions: 15,
      numberOfFinalists: 20,
    },
  });
  const department = await prisma.department.create({
    data: { eventId: EVENT, slug: 'investigacion', name: 'Investigación' },
  });
  const participant = await prisma.participant.create({
    data: {
      eventId: EVENT,
      nickname: 'Reset Uno',
      nicknameNormalized: 'reset uno',
      departmentId: department.id,
      language: 'es',
      email: 'reset-uno@icmab.es',
      emailNormalized: 'reset-uno@icmab.es',
      recoveryCodeHash: randomBytes(32).toString('hex'),
      session: {
        create: {
          eventId: EVENT,
          status: 'COMPLETED',
          startedAt: new Date('2026-08-01T10:00:00.000Z'),
          finishedAt: new Date('2026-08-01T10:05:00.000Z'),
          result: {
            create: {
              correctAnswers: 12,
              incorrectAnswers: 3,
              durationMs: 300_000,
              completedAt: new Date('2026-08-01T10:05:00.000Z'),
            },
          },
        },
      },
    },
  });
  await prisma.finalRound.create({
    data: {
      eventId: EVENT,
      status: 'QUESTION_ACTIVE',
      currentQuestionIndex: 0,
      startedAt: new Date('2026-08-01T11:00:00.000Z'),
      finishedAt: null,
      participants: {
        create: { participantId: participant.id, qualifyingRank: 1, confirmedAt: new Date('2026-08-01T10:50:00.000Z') },
      },
      questions: {
        create: bank.map((question, position) => ({
          originalQuestionId: question.id,
          position,
          correctOptionId: question.correctOptionId,
          category: question.category,
          openedAt: position === 0 ? new Date('2026-08-01T11:00:04.000Z') : null,
          closesAt: position === 0 ? new Date('2026-08-01T11:00:34.000Z') : null,
          ...(position === 0
            ? {
                answers: {
                  create: {
                    participantId: participant.id,
                    selectedOptionId: 'a',
                    isCorrect: false,
                    responseTimeMs: 1000,
                    answeredAt: new Date('2026-08-01T11:00:10.000Z'),
                  },
                },
              }
            : {}),
        })),
      },
      results: {
        create: {
          participantId: participant.id,
          correctAnswers: 0,
          totalResponseTimeMs: 1000,
          position: 1,
          sortIndex: 0,
          completedAt: new Date('2026-08-01T11:10:00.000Z'),
        },
      },
    },
  });

  const forbidden = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${EVENT}/reset-game`,
    headers: headers(adminCookie),
    payload: {},
  });
  expect(forbidden.statusCode).toBe(403);
  expect(await prisma.participant.count({ where: { eventId: EVENT } })).toBe(1);

  const resetFinal = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${EVENT}/reset-final`,
    headers: headers(superCookie),
    payload: {},
  });
  expect(resetFinal.statusCode).toBe(200);
  expect(resetFinal.json().snapshot.status).toBe('WAITING');
  expect(resetFinal.json().controls.start).toBe(true);
  const kept = await prisma.participant.findUnique({ where: { id: participant.id }, include: { session: true } });
  expect(kept?.session?.status).toBe('COMPLETED');
  const round = await prisma.finalRound.findUniqueOrThrow({
    where: { eventId: EVENT },
    include: { questions: true, participants: true, results: true },
  });
  expect(round.status).toBe('WAITING');
  expect(round.currentQuestionIndex).toBe(-1);
  expect(round.startedAt).toBeNull();
  expect(round.participants).toHaveLength(1);
  expect(round.questions).toHaveLength(10);
  expect(round.questions.every((question) => question.openedAt === null && question.closedAt === null)).toBe(true);
  expect(round.results).toHaveLength(0);
  expect(await prisma.finalAnswer.count({ where: { participantId: participant.id } })).toBe(0);
  expect((await prisma.event.findUniqueOrThrow({ where: { id: EVENT } })).status).toBe('QUALIFYING_CLOSED');

  const resetGame = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${EVENT}/reset-game`,
    headers: headers(superCookie),
    payload: {},
  });
  expect(resetGame.statusCode).toBe(200);
  expect(resetGame.json()).toMatchObject({ status: 'REGISTRATION_OPEN', nextStatus: 'QUALIFYING_ACTIVE' });
  expect(await prisma.participant.count({ where: { eventId: EVENT } })).toBe(0);
  expect(await prisma.gameSession.count({ where: { eventId: EVENT } })).toBe(0);
  const cleared = await prisma.finalRound.findUniqueOrThrow({ where: { eventId: EVENT }, include: { questions: true, participants: true } });
  expect(cleared.status).toBe('NOT_READY');
  expect(cleared.questions).toHaveLength(0);
  expect(cleared.participants).toHaveLength(0);
  expect(await prisma.question.count({ where: { id: { in: bank.map((question) => question.id) } } })).toBe(10);
});
