import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/app/buildApp.js';
import { createInitialSuperAdmin } from '../src/modules/admin/initialAdmin.js';
import { hashPassword } from '../src/modules/admin/passwords.js';
import { flushRankingNow, scheduleRankingRefresh } from '../src/modules/realtime/rankingPublisher.js';
import { readRanking } from '../src/modules/realtime/rankingService.js';
import { rankingDatabaseAllowed } from '../src/modules/realtime/rankingSimulator.js';
import { prisma } from '../src/plugins/prisma.js';
import { orderStandings } from '../../shared/ranking.js';
import { nicknameKey } from '../src/utils/nickname.js';

const PASSWORD = 'Correct-horse-battery';
const EVENT = 'event-demo-2026';
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ logger: false });
});

afterAll(async () => {
  await app.close();
});

function headers(cookie?: string) {
  return {
    'x-quiz-client': 'web',
    'content-type': 'application/json',
    ...(cookie ? { cookie: `qc_admin=${cookie}` } : {}),
  };
}

test('el alta web del primer administrador ya no existe y el comando local sigue creando la cuenta', async () => {
  const missing = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/setup',
    headers: headers(),
    payload: { username: 'intruso', password: PASSWORD },
  });
  expect(missing.statusCode).toBe(404);
  expect(await prisma.adminUser.count()).toBe(0);

  const created = await createInitialSuperAdmin('Inicial', PASSWORD);
  expect(created.username).toBe('inicial');
  const stored = await prisma.adminUser.findUniqueOrThrow({ where: { usernameNormalized: 'inicial' } });
  expect(stored.passwordHash).not.toBe(PASSWORD);
  expect(stored.role).toBe('SUPER_ADMIN');
  await expect(createInitialSuperAdmin('Otro', PASSWORD)).rejects.toMatchObject({ code: 'SUPER_ADMIN_EXISTS' });

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: headers(),
    payload: { username: 'inicial', password: PASSWORD },
  });
  expect(login.statusCode).toBe(200);
  const forbidden = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/users',
    headers: headers(),
    payload: { username: 'nuevo', role: 'ADMIN' },
  });
  expect(forbidden.statusCode).toBe(401);
});

test('un administrador normal no crea cuentas', async () => {
  await prisma.adminUser.create({
    data: {
      username: 'normal',
      usernameNormalized: 'normal',
      passwordHash: await hashPassword(PASSWORD),
      role: 'ADMIN',
      isActive: true,
    },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: headers(),
    payload: { username: 'normal', password: PASSWORD },
  });
  expect(login.statusCode).toBe(200);
  const cookie = String(login.headers['set-cookie']);
  const token = cookie.match(/qc_admin=([^;]+)/)?.[1];
  const denied = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/users',
    headers: headers(decodeURIComponent(token ?? '')),
    payload: { username: 'otro', role: 'ADMIN' },
  });
  expect(denied.statusCode).toBe(403);
});

test('la clasificación oficial desempata y deja fuera a quien no ha terminado', async () => {
  const department = await prisma.department.findFirstOrThrow({ where: { eventId: EVENT, slug: 'investigacion' } });
  const questions = await prisma.question.findMany({ where: { eventId: EVENT }, take: 5, select: { id: true } });
  const finish = {
    early: new Date('2026-11-05T10:00:00.000Z'),
    mid: new Date('2026-11-05T10:05:00.000Z'),
    late: new Date('2026-11-05T10:10:00.000Z'),
  };

  await finished('p-dina', 'Dina', 12, 90_000, finish.late, department.id);
  await finished('p-cal', 'Cal', 10, 40_000, finish.mid, department.id);
  await finished('p-ana', 'Ana', 10, 50_000, finish.early, department.id);
  await finished('p-bea', 'Bea', 10, 50_000, finish.late, department.id);
  await finished('p-b', 'Beta', 8, 1_000, finish.mid, department.id);
  await finished('p-a', 'Alfa', 8, 1_000, finish.mid, department.id);
  await playing('p-eli', 'Eli', 3, 5, new Date('2026-11-05T10:01:00.000Z'), department.id, questions.map((item) => item.id));
  await playing('p-gil', 'Gil', 3, 4, new Date('2026-11-05T10:02:00.000Z'), department.id, questions.map((item) => item.id));
  await registered('p-fox', 'Fox', department.id);

  scheduleRankingRefresh(EVENT);
  await flushRankingNow();
  const board = await readRanking(EVENT);

  expect(board.completed.map((row) => row.nickname)).toEqual(['Dina', 'Cal', 'Ana', 'Bea', 'Alfa', 'Beta']);
  expect(board.completed.map((row) => row.position)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(board.live.map((row) => row.nickname)).toEqual(['Eli', 'Gil']);
  expect(board.completed.some((row) => row.nickname === 'Fox' || row.nickname === 'Eli')).toBe(false);
  const standings = orderStandings(board.standings, Date.parse(board.generatedAt));
  expect(standings.map((row) => row.nickname)).toEqual(['Dina', 'Cal', 'Ana', 'Bea', 'Alfa', 'Beta', 'Gil', 'Eli']);
  expect(standings.map((row) => row.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(board.standings.some((row) => row.nickname === 'Fox')).toBe(false);
  expect(board.stats).toMatchObject({ registered: 9, playing: 2, completed: 6, questionCount: 15 });
  expect(JSON.stringify(board)).not.toContain('recoveryCode');
  expect(JSON.stringify(board)).not.toContain('participantId');

  await prisma.participant.update({ where: { id: 'p-dina' }, data: { nickname: 'Dina Nova', nicknameNormalized: nicknameKey('Dina Nova') } });
  scheduleRankingRefresh(EVENT);
  await flushRankingNow();
  const renamed = await readRanking(EVENT);
  expect(renamed.completed[0]?.nickname).toBe('Dina Nova');
  expect(renamed.version).toBeGreaterThan(board.version);
});

test('el simulador rechaza la base de uso diario', () => {
  expect(rankingDatabaseAllowed('postgresql://quiz:quiz@localhost:5432/quiz_challenge')).toBe(false);
  expect(rankingDatabaseAllowed('postgresql://quiz:quiz@localhost:5432/quiz_challenge_test')).toBe(true);
  expect(rankingDatabaseAllowed('postgresql://quiz:quiz@localhost:5432/quiz_challenge_e2e')).toBe(true);
});

async function finished(id: string, nickname: string, correct: number, durationMs: number, finishedAt: Date, departmentId: string) {
  await prisma.participant.create({
    data: {
      id,
      eventId: EVENT,
      nickname,
      nicknameNormalized: nicknameKey(nickname),
      departmentId,
      language: 'es',
      recoveryCodeHash: `hash-${id}`,
    },
  });
  await prisma.gameSession.create({
    data: {
      id: `s-${id}`,
      eventId: EVENT,
      participantId: id,
      status: 'COMPLETED',
      startedAt: new Date(finishedAt.getTime() - durationMs),
      finishedAt,
    },
  });
  await prisma.gameResult.create({
    data: {
      sessionId: `s-${id}`,
      correctAnswers: correct,
      incorrectAnswers: 20 - correct,
      durationMs,
      completedAt: finishedAt,
    },
  });
}

async function playing(
  id: string,
  nickname: string,
  correct: number,
  answered: number,
  startedAt: Date,
  departmentId: string,
  questionIds: string[],
) {
  await prisma.participant.create({
    data: {
      id,
      eventId: EVENT,
      nickname,
      nicknameNormalized: nicknameKey(nickname),
      departmentId,
      language: 'es',
      recoveryCodeHash: `hash-${id}`,
    },
  });
  await prisma.gameSession.create({
    data: {
      id: `s-${id}`,
      eventId: EVENT,
      participantId: id,
      status: 'IN_PROGRESS',
      startedAt,
      currentQuestionIndex: answered,
    },
  });
  await prisma.playerAnswer.createMany({
    data: questionIds.slice(0, answered).map((questionId, index) => ({
      sessionId: `s-${id}`,
      questionId,
      selectedOptionId: 'a',
      isCorrect: index < correct,
      answeredAt: startedAt,
    })),
  });
}

async function registered(id: string, nickname: string, departmentId: string) {
  await prisma.participant.create({
    data: {
      id,
      eventId: EVENT,
      nickname,
      nicknameNormalized: nicknameKey(nickname),
      departmentId,
      language: 'es',
      recoveryCodeHash: `hash-${id}`,
    },
  });
  await prisma.gameSession.create({
    data: { eventId: EVENT, participantId: id, status: 'REGISTERED' },
  });
}
