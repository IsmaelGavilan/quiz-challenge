import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { FinalSnapshot } from '../../shared/final.js';
import { buildApp } from '../src/app/buildApp.js';
import { hashPassword } from '../src/modules/admin/passwords.js';
import { reconcileActiveFinals } from '../src/modules/final/finalService.js';
import { attachRealtime } from '../src/modules/realtime/socketServer.js';
import { resetRankingCache } from '../src/modules/realtime/rankingService.js';
import { prisma } from '../src/plugins/prisma.js';
import { ManualClock } from '../src/utils/clock.js';

const EVENT = 'event-demo-2026';
const PASSWORD = 'Correct-horse-battery';
const clock = new ManualClock();
let app: FastifyInstance;
let baseUrl = '';

beforeAll(async () => {
  await boot();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

beforeEach(() => {
  clock.set(new Date('2026-08-01T10:00:00.000Z'));
});

async function boot(): Promise<void> {
  app = await buildApp({ clock, logger: false });
  await app.ready();
  attachRealtime(app);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
}

function headers(cookie?: string, name = 'qc_admin') {
  return {
    'x-quiz-client': 'web',
    'content-type': 'application/json',
    ...(cookie ? { cookie: `${name}=${cookie}` } : {}),
  };
}

function cookieFrom(response: { headers: Record<string, unknown> }, name: string): string {
  const raw = response.headers['set-cookie'];
  const line = Array.isArray(raw) ? raw.join(';') : typeof raw === 'string' ? raw : '';
  const match = line.match(new RegExp(`${name}=([^;]+)`));
  if (!match?.[1]) throw new Error(`Falta la cookie ${name}`);
  return decodeURIComponent(match[1]);
}

async function createAdmin(role: 'SUPER_ADMIN' | 'ADMIN', username: string) {
  await prisma.adminUser.create({
    data: {
      username,
      usernameNormalized: username,
      passwordHash: await hashPassword(PASSWORD),
      role,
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
  return cookieFrom(response, 'qc_admin');
}

async function qualifier(nickname: string, correct: number, durationMs: number, finishedAt: string, completed = true) {
  const department = await prisma.department.findFirstOrThrow({ where: { eventId: EVENT, slug: 'investigacion' } });
  return prisma.participant.create({
    data: {
      eventId: EVENT,
      nickname,
      nicknameNormalized: nickname.toLocaleLowerCase('es'),
      departmentId: department.id,
      language: 'es',
      recoveryCodeHash: randomBytes(32).toString('hex'),
      session: {
        create: {
          eventId: EVENT,
          status: completed ? 'COMPLETED' : 'IN_PROGRESS',
          startedAt: new Date(new Date(finishedAt).getTime() - durationMs),
          finishedAt: completed ? new Date(finishedAt) : null,
          currentQuestionIndex: completed ? 19 : 4,
          ...(completed
            ? {
                result: {
                  create: {
                    correctAnswers: correct,
                    incorrectAnswers: 20 - correct,
                    durationMs,
                    completedAt: new Date(finishedAt),
                  },
                },
              }
            : {}),
        },
      },
    },
  });
}

async function registered(nickname: string, correct: number, durationMs: number) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: `${nickname}@icmab.es`, departmentId: 'investigacion', language: 'es' },
  });
  expect(response.statusCode).toBe(201);
  const cookie = cookieFrom(response, 'qc_session');
  const code = response.json().recoveryCode as string;
  const participant = await prisma.participant.findFirstOrThrow({
    where: { emailNormalized: `${nickname.toLowerCase()}@icmab.es` },
  });
  const finishedAt = new Date(clock.now().getTime() + durationMs);
  await prisma.gameSession.update({
    where: { participantId: participant.id },
    data: {
      status: 'COMPLETED',
      startedAt: clock.now(),
      finishedAt,
      currentQuestionIndex: 19,
      result: { create: { correctAnswers: correct, incorrectAnswers: 20 - correct, durationMs, completedAt: finishedAt } },
    },
  });
  return { cookie, code, participantId: participant.id, nickname: participant.nickname };
}

async function selectQuestions(admin: string, count = 10) {
  const questions = await prisma.question.findMany({
    where: { eventId: EVENT, status: 'published' },
    orderBy: { id: 'asc' },
    take: count,
    include: { translations: true },
  });
  const response = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/final-selection',
    headers: headers(admin),
    payload: { questionIds: questions.map((item) => item.id) },
  });
  return { response, questions };
}

async function prepareAndStart(admin: string, seconds = 1) {
  const prepared = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/final/prepare',
    headers: headers(admin),
    payload: { questionTimeSeconds: seconds },
  });
  expect(prepared.statusCode).toBe(200);
  expect(prepared.json().snapshot.status).toBe('WAITING');
  const started = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/final/start',
    headers: headers(admin),
    payload: {},
  });
  expect(started.statusCode).toBe(200);
  return started.json();
}

test('la propuesta ordena la clasificatoria y deja fuera a quien no ha terminado', async () => {
  await qualifier('Dina', 8, 1_000, '2026-08-01T09:00:02.000Z');
  await qualifier('Cal', 8, 2_000, '2026-08-01T09:00:01.000Z');
  await qualifier('Ana', 8, 1_000, '2026-08-01T09:00:05.000Z');
  await qualifier('Bea', 7, 500, '2026-08-01T09:00:03.000Z');
  await qualifier('Fox', 20, 100, '2026-08-01T09:00:04.000Z', false);
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  const proposal = await app.inject({ method: 'GET', url: '/api/v1/admin/final/proposal', headers: headers(admin) });
  expect(proposal.statusCode).toBe(200);
  const body = proposal.json();
  expect(body.slots).toBe(20);
  expect(body.candidates.map((item: { nickname: string }) => item.nickname)).toEqual(['Dina', 'Ana', 'Cal', 'Bea']);
  expect(body.candidates.filter((item: { proposed: boolean }) => item.proposed).map((item: { nickname: string }) => item.nickname)).toEqual(['Dina', 'Ana', 'Cal', 'Bea']);
  expect(body.shortfall).toBe(true);
  expect(JSON.stringify(body)).not.toContain('Fox');
});

test('entran los 20 mejores que han terminado y el puesto 21 se queda fuera', async () => {
  for (let index = 0; index < 21; index += 1) {
    await qualifier(
      `P${String(index).padStart(2, '0')}`,
      30 - index,
      1_000,
      `2026-08-01T09:00:${String(index).padStart(2, '0')}.000Z`,
    );
  }
  await qualifier('Fox', 40, 100, '2026-08-01T09:01:00.000Z', false);
  const admin = await createAdmin('SUPER_ADMIN', 'final-top');
  const proposal = await app.inject({ method: 'GET', url: '/api/v1/admin/final/proposal', headers: headers(admin) });
  expect(proposal.statusCode).toBe(200);
  const body = proposal.json();
  const proposed = body.candidates.filter((item: { proposed: boolean }) => item.proposed).map((item: { nickname: string }) => item.nickname);
  expect(body.slots).toBe(20);
  expect(body.shortfall).toBe(false);
  expect(proposed).toHaveLength(20);
  expect(proposed[0]).toBe('P00');
  expect(proposed[19]).toBe('P19');
  expect(proposed).not.toContain('P20');
  expect(JSON.stringify(body)).not.toContain('Fox');
});

test('confirmar congela la lista y un jugador ajeno no entra', async () => {
  await qualifier('Dina', 9, 1_000, '2026-08-01T09:00:02.000Z');
  const outsider = await registered('Nerea', 1, 5_000);
  await prisma.event.update({ where: { id: EVENT }, data: { numberOfFinalists: 1, status: 'QUALIFYING_CLOSED' } });
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  const confirmed = await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  expect(confirmed.statusCode).toBe(200);
  expect(confirmed.json().confirmed).toBe(true);
  await qualifier('Zeta', 20, 100, '2026-08-01T09:10:00.000Z');
  const again = await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  expect(again.statusCode).toBe(409);
  expect(again.json().error.code).toBe('FINALISTS_FROZEN');
  const proposal = await app.inject({ method: 'GET', url: '/api/v1/admin/final/proposal', headers: headers(admin) });
  expect(proposal.json().candidates.find((item: { nickname: string }) => item.nickname === 'Zeta').proposed).toBe(false);
  const denied = await app.inject({
    method: 'POST',
    url: '/api/v1/final/answer',
    headers: headers(outsider.cookie, 'qc_session'),
    payload: { finalQuestionId: 'x', optionId: 'a' },
  });
  expect(denied.statusCode).toBe(403);
  expect(denied.json().error.code).toBe('NOT_A_FINALIST');
  const me = await app.inject({ method: 'GET', url: '/api/v1/final/me', headers: headers(outsider.cookie, 'qc_session') });
  expect(me.json().eligible).toBe(false);
  expect(me.json().snapshot).toBeNull();
});

test('preparar exige 10 preguntas válidas y congela el enunciado', async () => {
  const player = await registered('Dina', 8, 1_000);
  await prisma.event.update({ where: { id: EVENT }, data: { numberOfFinalists: 1, status: 'QUALIFYING_CLOSED' } });
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  const short = await selectQuestions(admin, 9);
  expect(short.response.statusCode).toBe(200);
  const rejected = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/final/prepare',
    headers: headers(admin),
    payload: { questionTimeSeconds: 1 },
  });
  expect(rejected.statusCode).toBe(409);
  expect(rejected.json().error.code).toBe('QUESTIONS_INVALID');
  const selected = await selectQuestions(admin, 10);
  expect(selected.response.statusCode).toBe(200);
  const prepared = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/final/prepare',
    headers: headers(admin),
    payload: { questionTimeSeconds: 1 },
  });
  expect(prepared.statusCode).toBe(200);
  const original = selected.questions[0];
  expect(original).toBeTruthy();
  const spanish = original!.translations.find((item) => item.language === 'es');
  expect(spanish?.text.length).toBeGreaterThan(0);
  await prisma.questionTranslation.update({
    where: { questionId_language: { questionId: original!.id, language: 'es' } },
    data: { text: `${spanish!.text} editado` },
  });
  const stored = await prisma.finalQuestion.findFirstOrThrow({
    where: { originalQuestionId: original!.id },
    include: { translations: true },
  });
  expect(stored.position).toBe(0);
  expect(stored.translations.map((item) => item.language).sort()).toEqual(['ca', 'en', 'es']);
  expect(stored.translations.find((item) => item.language === 'es')?.text).toBe(spanish!.text);
  await prisma.questionTranslation.update({
    where: { questionId_language: { questionId: original!.id, language: 'es' } },
    data: { text: spanish!.text },
  });
  const locked = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/final-selection',
    headers: headers(admin),
    payload: { questionIds: selected.questions.map((item) => item.id).reverse() },
  });
  expect(locked.statusCode).toBe(409);
  expect(player.participantId).toBeTruthy();
});

test('la cuenta atrás, el cierre y la siguiente pregunta son comunes e idempotentes', async () => {
  const first = await registered('Dina', 8, 1_000);
  const second = await registered('Nerea', 7, 2_000);
  await prisma.event.update({ where: { id: EVENT }, data: { numberOfFinalists: 2, status: 'QUALIFYING_CLOSED' } });
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  await selectQuestions(admin);
  await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  const started = await prepareAndStart(admin);
  const countdown = started.snapshot.countdownStartsAt as string;
  const repeated = await app.inject({ method: 'POST', url: '/api/v1/admin/final/start', headers: headers(admin), payload: {} });
  expect(repeated.json().snapshot.countdownStartsAt).toBe(countdown);
  expect(repeated.json().snapshot.status).toBe('COUNTDOWN');
  const early = await app.inject({ method: 'POST', url: '/api/v1/admin/final/next', headers: headers(admin), payload: {} });
  expect(early.statusCode).toBe(409);
  clock.advance(4_000);
  const open = await app.inject({ method: 'GET', url: '/api/v1/final/live' });
  const live = open.json() as FinalSnapshot;
  expect(live.status).toBe('QUESTION_ACTIVE');
  expect(live.question?.position).toBe(1);
  expect(live.question?.correctOptionId).toBeNull();
  const questionId = live.question?.id ?? '';
  const correct = await prisma.finalQuestion.findUniqueOrThrow({ where: { id: questionId } });
  const wrong = correct.correctOptionId === 'a' ? 'b' : 'a';
  clock.advance(200);
  const good = await app.inject({
    method: 'POST',
    url: '/api/v1/final/answer',
    headers: headers(first.cookie, 'qc_session'),
    payload: { finalQuestionId: questionId, optionId: correct.correctOptionId },
  });
  expect(good.statusCode).toBe(200);
  expect(good.json().yourCorrect).toBeNull();
  expect(good.json().registeredAnswer).toBe(true);
  const duplicate = await app.inject({
    method: 'POST',
    url: '/api/v1/final/answer',
    headers: headers(first.cookie, 'qc_session'),
    payload: { finalQuestionId: questionId, optionId: wrong },
  });
  expect(duplicate.statusCode).toBe(409);
  expect(duplicate.json().error.code).toBe('ALREADY_ANSWERED');
  const recovered = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: first.code },
  });
  expect(recovered.statusCode).toBe(200);
  const otherDevice = await app.inject({
    method: 'POST',
    url: '/api/v1/final/answer',
    headers: headers(cookieFrom(recovered, 'qc_session'), 'qc_session'),
    payload: { finalQuestionId: questionId, optionId: wrong },
  });
  expect(otherDevice.statusCode).toBe(409);
  const bad = await app.inject({
    method: 'POST',
    url: '/api/v1/final/answer',
    headers: headers(second.cookie, 'qc_session'),
    payload: { finalQuestionId: questionId, optionId: wrong },
  });
  expect(bad.statusCode).toBe(200);
  clock.advance(799);
  const still = await app.inject({ method: 'POST', url: '/api/v1/admin/final/next', headers: headers(admin), payload: {} });
  expect(still.statusCode).toBe(409);
  expect(still.json().error.code).toBe('QUESTION_OPEN');
  clock.advance(1);
  await reconcileActiveFinals();
  const closed = await prisma.finalQuestion.findUniqueOrThrow({ where: { id: questionId }, include: { answers: true } });
  expect(closed.closedAt).toBeTruthy();
  const dina = closed.answers.find((item) => item.participantId === first.participantId);
  const nerea = closed.answers.find((item) => item.participantId === second.participantId);
  expect(dina?.isCorrect).toBe(true);
  expect(dina?.responseTimeMs).toBe(200);
  expect(nerea?.isCorrect).toBe(false);
  expect(nerea?.responseTimeMs).toBe(200);
  const late = await app.inject({
    method: 'POST',
    url: '/api/v1/final/answer',
    headers: headers(second.cookie, 'qc_session'),
    payload: { finalQuestionId: questionId, optionId: correct.correctOptionId },
  });
  expect(late.statusCode).toBe(409);
  const shown = await app.inject({ method: 'GET', url: '/api/v1/final/live' });
  expect(shown.json().question.correctOptionId).toBe(correct.correctOptionId);
  expect(shown.json().ranking[0].nickname).toBe(first.nickname);
  expect(shown.json().ranking[0].correctAnswers).toBe(1);
  const next = await app.inject({ method: 'POST', url: '/api/v1/admin/final/next', headers: headers(admin), payload: {} });
  expect(next.statusCode).toBe(200);
  expect(next.json().snapshot.question.position).toBe(2);
  const blocked = await app.inject({ method: 'POST', url: '/api/v1/admin/final/next', headers: headers(admin), payload: {} });
  expect(blocked.statusCode).toBe(409);
  expect((await prisma.finalQuestion.count({ where: { openedAt: { not: null } } }))).toBe(2);
});

test('quien no responde suma el tiempo completo y el reinicio no reabre la pregunta', async () => {
  const player = await registered('Olga', 6, 3_000);
  await prisma.event.update({ where: { id: EVENT }, data: { numberOfFinalists: 1, status: 'QUALIFYING_CLOSED' } });
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  await selectQuestions(admin);
  await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  await prepareAndStart(admin);
  clock.advance(4_000);
  await app.inject({ method: 'GET', url: '/api/v1/final/live' });
  clock.advance(1_000);
  await app.close();
  await boot();
  const after = await app.inject({ method: 'GET', url: '/api/v1/final/live' });
  expect(after.json().status).toBe('QUESTION_CLOSED');
  const answer = await prisma.finalAnswer.findFirstOrThrow({ where: { participantId: player.participantId } });
  expect(answer.answeredAt).toBeNull();
  expect(answer.isCorrect).toBe(false);
  expect(answer.responseTimeMs).toBe(1_000);
  const me = await app.inject({ method: 'GET', url: '/api/v1/final/me', headers: headers(player.cookie, 'qc_session') });
  expect(me.json().registeredAnswer).toBe(false);
  expect(me.json().yourCorrect).toBe(false);
  expect(me.json().scoreTimeMs).toBe(1_000);
});

test('el resultado de la final no usa los aciertos de la clasificatoria y un empate no inventa ganador', async () => {
  const slow = await registered('Lenta', 20, 9_000);
  const fast = await registered('Rapida', 1, 1_000);
  await prisma.event.update({ where: { id: EVENT }, data: { numberOfFinalists: 2, status: 'QUALIFYING_CLOSED' } });
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  await selectQuestions(admin);
  await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  await prepareAndStart(admin);
  for (let step = 0; step < 10; step += 1) {
    if (step === 0) clock.advance(4_000);
    const live = await app.inject({ method: 'GET', url: '/api/v1/final/live' });
    expect(live.json().status).toBe('QUESTION_ACTIVE');
    if (step === 0) {
      const questionId = live.json().question.id as string;
      const row = await prisma.finalQuestion.findUniqueOrThrow({ where: { id: questionId } });
      clock.advance(100);
      const answered = await app.inject({
        method: 'POST',
        url: '/api/v1/final/answer',
        headers: headers(fast.cookie, 'qc_session'),
        payload: { finalQuestionId: questionId, optionId: row.correctOptionId },
      });
      expect(answered.statusCode).toBe(200);
      clock.advance(900);
    } else {
      clock.advance(1_000);
    }
    await reconcileActiveFinals();
    if (step < 9) {
      const next = await app.inject({ method: 'POST', url: '/api/v1/admin/final/next', headers: headers(admin), payload: {} });
      expect(next.statusCode).toBe(200);
    }
  }
  const finished = await app.inject({ method: 'POST', url: '/api/v1/admin/final/finish', headers: headers(admin), payload: {} });
  expect(finished.statusCode).toBe(200);
  expect(finished.json().snapshot.outcome.kind).toBe('winner');
  expect(finished.json().snapshot.outcome.nickname).toBe(fast.nickname);
  const repeat = await app.inject({ method: 'POST', url: '/api/v1/admin/final/finish', headers: headers(admin), payload: {} });
  expect(repeat.statusCode).toBe(200);
  expect(repeat.json().snapshot.status).toBe('COMPLETED');
  const stored = await prisma.finalResult.findMany({ orderBy: { sortIndex: 'asc' } });
  expect(stored.map((item) => item.correctAnswers)).toEqual([1, 0]);
  resetRankingCache();
  const qualifying = await app.inject({ method: 'GET', url: '/api/v1/ranking' });
  expect(qualifying.json().completed.map((item: { nickname: string }) => item.nickname)[0]).toBe(slow.nickname);
  expect(slow.participantId).not.toBe(fast.participantId);

  await prisma.finalRound.deleteMany();
  await prisma.participant.deleteMany({ where: { eventId: EVENT } });
  await prisma.event.update({ where: { id: EVENT }, data: { status: 'QUALIFYING_ACTIVE', numberOfFinalists: 2 } });
  const tiedA = await registered('Alfa', 3, 2_000);
  const tiedB = await registered('Beta', 3, 2_000);
  await prisma.event.update({ where: { id: EVENT }, data: { status: 'QUALIFYING_CLOSED' } });
  await selectQuestions(admin);
  await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  await prepareAndStart(admin);
  for (let step = 0; step < 10; step += 1) {
    clock.advance(step === 0 ? 4_000 : 0);
    if (step > 0) {
      const opened = await app.inject({ method: 'GET', url: '/api/v1/final/live' });
      expect(opened.json().status).toBe('QUESTION_ACTIVE');
    } else {
      await app.inject({ method: 'GET', url: '/api/v1/final/live' });
    }
    clock.advance(1_000);
    await reconcileActiveFinals();
    if (step < 9) {
      expect((await app.inject({ method: 'POST', url: '/api/v1/admin/final/next', headers: headers(admin), payload: {} })).statusCode).toBe(200);
    }
  }
  const tie = await app.inject({ method: 'POST', url: '/api/v1/admin/final/finish', headers: headers(admin), payload: {} });
  expect(tie.json().snapshot.outcome.kind).toBe('tie');
  expect(tie.json().snapshot.outcome.nicknames.sort()).toEqual([tiedA.nickname, tiedB.nickname].sort());
  expect(tiedA.participantId).not.toBe(tiedB.participantId);
});

test('un administrador normal y un espectador no dirigen la final', async () => {
  const admin = await createAdmin('ADMIN', 'final-admin');
  const proposal = await app.inject({ method: 'GET', url: '/api/v1/admin/final/proposal', headers: headers(admin) });
  expect(proposal.statusCode).toBe(403);
  const start = await app.inject({ method: 'POST', url: '/api/v1/admin/final/start', headers: headers(admin), payload: {} });
  expect(start.statusCode).toBe(403);
  const stranger = await app.inject({ method: 'POST', url: '/api/v1/admin/final/start', headers: headers(), payload: {} });
  expect(stranger.statusCode).toBe(401);
  const player = await registered('Visitante', 4, 1_000);
  const asPlayer = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/final/finish',
    headers: headers(player.cookie, 'qc_session'),
    payload: {},
  });
  expect(asPlayer.statusCode).toBe(401);
});

test('dos clientes reciben el mismo estado y un evento ajeno se rechaza', async () => {
  const admin = await createAdmin('SUPER_ADMIN', 'final-super');
  await registered('Dina', 5, 1_000);
  await prisma.event.update({ where: { id: EVENT }, data: { numberOfFinalists: 1, status: 'QUALIFYING_CLOSED' } });
  await selectQuestions(admin);
  await app.inject({ method: 'POST', url: '/api/v1/admin/final/finalists', headers: headers(admin), payload: {} });
  const first = await connectFinal();
  const second = await connectFinal();
  const forbidden = await new Promise<string>((resolve) => {
    first.emit('final:subscribe', { eventId: 'event-other' }, (result: { ok: boolean; error?: string }) => resolve(result.error ?? ''));
  });
  expect(forbidden).toBe('FORBIDDEN');
  const pending = Promise.all([waitState(first), waitState(second)]);
  await prepareAndStart(admin);
  const states = await pending;
  expect(states[0]?.status).toBe('COUNTDOWN');
  expect(states[1]?.version).toBe(states[0]?.version);
  first.close();
  second.close();
});

function connectFinal(): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, { transports: ['websocket'], reconnection: false });
    socket.on('connect', () => {
      socket.emit('final:subscribe', { eventId: EVENT }, (result: { ok: boolean }) => {
        if (result.ok) resolve(socket);
        else reject(new Error('no suscrito'));
      });
    });
    socket.on('connect_error', reject);
  });
}

function waitState(socket: Socket): Promise<FinalSnapshot | undefined> {
  return new Promise((resolve) => {
    socket.on('final:state', (body: FinalSnapshot) => {
      if (body.status === 'COUNTDOWN') resolve(body);
    });
  });
}
