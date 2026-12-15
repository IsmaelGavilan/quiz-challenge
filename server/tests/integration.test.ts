import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { buildApp } from '../src/app/buildApp.js';
import { ManualClock } from '../src/utils/clock.js';
import { prisma } from '../src/plugins/prisma.js';

const clock = new ManualClock();
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ clock, logger: false });
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

beforeEach(() => {
  clock.set(new Date('2026-06-01T10:00:00.000Z'));
});

function headers(cookie?: string) {
  return {
    'x-quiz-client': 'web',
    'content-type': 'application/json',
    ...(cookie ? { cookie: `qc_session=${cookie}` } : {}),
  };
}

function cookieFrom(response: unknown): string {
  const candidate = response as {
    cookies?: { name: string; value: string }[];
    headers?: Record<string, unknown>;
  };
  const parsed = candidate.cookies?.find((item) => item.name === 'qc_session');
  if (parsed) return parsed.value;
  const raw = candidate.headers?.['set-cookie'];
  const line = Array.isArray(raw) ? raw.join(';') : typeof raw === 'string' ? raw : '';
  const match = line.match(/qc_session=([^;]+)/);
  if (!match?.[1]) throw new Error('Falta la cookie de sesión');
  return decodeURIComponent(match[1]);
}

async function register(label: string, language: 'es' | 'ca' | 'en' = 'es') {
  const email = label.includes('@') ? label : `${label}@icmab.es`;
  return app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email, departmentId: 'investigacion', language },
  });
}

async function registeredCookie(nickname: string) {
  const response = await register(nickname);
  expect(response.statusCode).toBe(201);
  return { response, cookie: cookieFrom(response), body: response.json() };
}

async function start(cookie: string) {
  return app.inject({ method: 'POST', url: '/api/v1/game/start', headers: headers(cookie), payload: {} });
}

async function current(cookie: string) {
  return app.inject({ method: 'GET', url: '/api/v1/game/current', headers: headers(cookie) });
}

async function answer(cookie: string, questionId: string, optionId: string, extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/game/answer',
    headers: headers(cookie),
    payload: { questionId, optionId, ...extra },
  });
}

function snapshotText(
  rows: { language: string; text: string; optionA: string; optionB: string; optionC: string }[],
): string[] {
  return rows
    .map((row) => `${row.language}|${row.text}|${row.optionA}|${row.optionB}|${row.optionC}`)
    .sort();
}

function keysOf(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    value.forEach((item) => keysOf(item, found));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      found.add(key);
      keysOf(child, found);
    }
  }
  return found;
}

async function playToEnd(cookie: string) {
  let last: { questionId: string; optionId: string } | null = null;
  for (let step = 0; step < 15; step += 1) {
    const state = (await current(cookie)).json();
    const optionId = state.question.options[0].id as string;
    clock.advance(1000);
    const answered = await answer(cookie, state.question.id, optionId);
    expect(answered.statusCode).toBe(200);
    last = { questionId: state.question.id, optionId };
    if (step < 14) {
      const advanced = await app.inject({
      method: 'POST',
      url: '/api/v1/game/advance',
      headers: headers(cookie),
      payload: {},
    });
      expect(advanced.statusCode).toBe(200);
    }
  }
  return last;
}

test('registra un participante y devuelve el código una sola vez', async () => {
  const { body, cookie } = await registeredCookie('Laia');
  expect(body.recoveryCode).toMatch(/^QZ-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}(?:-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}){2}$/);
  expect(body.participant.nickname).toMatch(/^\p{L}+ \d{2}$/u);
  expect(keysOf(body).has('email')).toBe(false);
  expect(body.participant.departmentId).toBe('it');
  expect(body.session.status).toBe('REGISTERED');
  expect(keysOf(body).has('recoveryCodeHash')).toBe(false);

  const again = (await current(cookie)).json();
  expect(again.recoveryCode).toBeUndefined();
  expect(keysOf(again).has('recoveryCode')).toBe(false);

  const stored = await prisma.participant.findFirstOrThrow({ where: { emailNormalized: 'laia@icmab.es' } });
  expect(body.participant.nickname).toBe(stored.nickname);
  expect(stored.emailNormalized).toBe('laia@icmab.es');
  expect(stored.recoveryCodeHash).toMatch(/^[a-f0-9]{64}$/);
  expect(stored.recoveryCodeHash.includes(body.recoveryCode)).toBe(false);
  expect(await prisma.gameSession.count()).toBe(1);
});

test('rechaza un correo que no pertenece a icmab.es', async () => {
  const rejected = await register('persona@gmail.com');
  expect(rejected.statusCode).toBe(400);
  expect(rejected.json().error.fields.email).toBe('invalid');
  expect(await prisma.participant.count()).toBe(0);

  const accepted = await register('Persona@ICMAB.ES');
  expect(accepted.statusCode).toBe(201);
  const stored = await prisma.participant.findFirstOrThrow({ where: { emailNormalized: 'persona@icmab.es' } });
  expect(stored.email).toBe('Persona@ICMAB.ES');
});

test('rechaza un correo duplicado aunque cambie las mayúsculas', async () => {
  await registeredCookie('Marc');
  const second = await register('MARC');
  expect(second.statusCode).toBe(409);
  expect(second.json().error.code).toBe('EMAIL_TAKEN');
  expect(await prisma.participant.count()).toBe(1);
});

test('dos registros simultáneos con el mismo correo crean una sola participación', async () => {
  const [first, second] = await Promise.all([register('Nuria'), register('nuria')]);
  const statuses = [first.statusCode, second.statusCode].sort();
  expect(statuses).toEqual([201, 409]);
  expect(await prisma.participant.count()).toBe(1);
  expect(await prisma.gameSession.count()).toBe(1);
});

test('genera códigos de recuperación distintos', async () => {
  const codes = new Set<string>();
  for (let index = 0; index < 12; index += 1) {
    const { body } = await registeredCookie(`Jug${index}`);
    codes.add(body.recoveryCode as string);
  }
  expect(codes.size).toBe(12);
  const hashes = await prisma.participant.findMany({ select: { recoveryCodeHash: true } });
  expect(new Set(hashes.map((item) => item.recoveryCodeHash)).size).toBe(12);
});

test('recupera la partida con un código válido y rechaza uno inválido', async () => {
  const { body } = await registeredCookie('Elena');
  const recovered = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: body.recoveryCode },
  });
  expect(recovered.statusCode).toBe(200);
  expect(recovered.json().participant.nickname).toBe(body.participant.nickname);
  expect(recovered.json().participant.departmentId).toBe('it');
  expect(keysOf(recovered.json()).has('recoveryCodeHash')).toBe(false);

  const invalid = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: 'QZ-AAAA-AAAA-AAAA' },
  });
  expect(invalid.statusCode).toBe(401);
  expect(invalid.json().error.code).toBe('INVALID_CODE');
  expect(JSON.stringify(invalid.json())).not.toContain('Elena');
});

test('limita los intentos fallidos de recuperación', async () => {
  for (let index = 0; index < 8; index += 1) {
    const attempt = await app.inject({
      method: 'POST',
      url: '/api/v1/sessions/recover',
      headers: headers(),
      payload: { code: `malo-${index}` },
    });
    expect(attempt.statusCode).toBe(401);
  }
  const blocked = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: 'malo-final' },
  });
  expect(blocked.statusCode).toBe(429);
  expect(blocked.json().error.code).toBe('RATE_LIMITED');
});

test('inicia una partida de 15 preguntas, 3 de cada grupo, sin revelar la correcta', async () => {
  const { cookie } = await registeredCookie('Pol');
  const [first, second] = await Promise.all([start(cookie), start(cookie)]);
  expect(first.statusCode).toBe(200);
  expect(second.statusCode).toBe(200);
  const state = first.json();
  expect(state.session.status).toBe('IN_PROGRESS');
  expect(state.session.totalQuestions).toBe(15);
  expect(state.session.startedAt).toBe(second.json().session.startedAt);
  expect(state.revealed).toBeNull();
  expect(keysOf(state).has('correctOptionId')).toBe(false);
  expect(state.question.options).toHaveLength(3);

  const rows = await prisma.sessionQuestion.findMany({ include: { question: { include: { categoryRef: true } } } });
  expect(rows).toHaveLength(15);
  expect(new Set(rows.map((row) => row.questionId)).size).toBe(15);
  const perGroup = new Map<string, number>();
  for (const row of rows) {
    expect(row.category).toBe(row.question.categoryRef.slug);
    perGroup.set(row.category, (perGroup.get(row.category) ?? 0) + 1);
  }
  expect([...perGroup.values()]).toEqual([3, 3, 3, 3, 3]);
  expect(await prisma.gameSession.count()).toBe(1);
});

test('no inicia la partida si un grupo no tiene 3 preguntas publicadas', async () => {
  const { cookie } = await registeredCookie('Biel');
  const group = await prisma.category.findFirstOrThrow({
    where: { eventId: 'event-demo-2026', slug: 'investigacion' },
  });
  await prisma.question.updateMany({ where: { categoryId: group.id }, data: { status: 'draft' } });
  const response = await start(cookie);
  expect(response.statusCode).toBe(409);
  expect(response.json().error.code).toBe('NOT_ENOUGH_QUESTIONS');
  const session = await prisma.gameSession.findFirstOrThrow();
  expect(session.status).toBe('REGISTERED');
  expect(session.startedAt).toBeNull();
  expect(await prisma.sessionQuestion.count()).toBe(0);
});

test('guarda la respuesta, rechaza otra distinta y no acepta una pregunta ajena', async () => {
  const ana = await registeredCookie('Ana');
  const bel = await registeredCookie('Berta');
  await start(ana.cookie);
  await start(bel.cookie);
  const anaState = (await current(ana.cookie)).json();
  const belState = (await current(bel.cookie)).json();
  const option = anaState.question.options[0].id as string;
  const other = anaState.question.options[1].id as string;

  const stored = await prisma.sessionQuestion.findFirstOrThrow({ where: { questionId: anaState.question.id } });
  const wrong = (anaState.question.options as Array<{ id: string }>).find((item) => item.id !== stored.correctOptionId)?.id;
  const saved = await answer(ana.cookie, anaState.question.id, wrong ?? option);
  expect(saved.statusCode).toBe(200);
  expect(saved.json().revealed.isCorrect).toBe(false);
  expect(keysOf(saved.json()).has('correctOptionId')).toBe(true);

  const repeated = await answer(ana.cookie, anaState.question.id, wrong ?? option);
  expect(repeated.statusCode).toBe(200);
  expect(repeated.json().revealed.selectedOptionId).toBe(wrong ?? option);
  expect(await prisma.playerAnswer.count()).toBe(1);

  const changed = await answer(ana.cookie, anaState.question.id, stored.correctOptionId);
  expect(changed.statusCode).toBe(200);
  expect(changed.json().revealed.isCorrect).toBe(true);
  expect(changed.json().revealed.selectedOptionId).toBe(stored.correctOptionId);

  const locked = await answer(ana.cookie, anaState.question.id, wrong ?? other);
  expect(locked.statusCode).toBe(409);
  expect(locked.json().error.code).toBe('ALREADY_ANSWERED');
  expect(await prisma.playerAnswer.count()).toBe(1);

  const anaRows = await prisma.sessionQuestion.findMany({
    where: { session: { participant: { emailNormalized: 'ana@icmab.es' } } },
  });
  const foreign = anaRows.find((row) => row.questionId !== belState.question.id);
  expect(foreign).toBeTruthy();
  const cross = await answer(bel.cookie, foreign!.questionId, 'a', { participantId: ana.body.participantId });
  expect(cross.statusCode).toBe(409);
  expect(await prisma.playerAnswer.count({ where: { session: { participant: { emailNormalized: 'ana@icmab.es' } } } })).toBe(1);
  expect(await prisma.playerAnswer.count({ where: { session: { participant: { emailNormalized: 'berta@icmab.es' } } } })).toBe(0);
});

test('dos respuestas simultáneas distintas dejan una sola fila', async () => {
  const { cookie } = await registeredCookie('Otto');
  await start(cookie);
  const state = (await current(cookie)).json();
  const [first, second] = await Promise.all([
    answer(cookie, state.question.id, state.question.options[0].id),
    answer(cookie, state.question.id, state.question.options[1].id),
  ]);
  const statuses = [first.statusCode, second.statusCode].sort();
  expect(statuses).toEqual([200, 409]);
  expect(await prisma.playerAnswer.count()).toBe(1);
});

test('recupera el progreso en el mismo navegador y desde otro', async () => {
  const { cookie, body } = await registeredCookie('Irene');
  await start(cookie);
  const state = (await current(cookie)).json();
  clock.advance(5000);
  await answer(cookie, state.question.id, state.question.options[0].id);

  const closed = await app.inject({ method: 'GET', url: '/api/v1/sessions/me', headers: headers() });
  expect(closed.statusCode).toBe(401);

  const sameBrowser = (await current(cookie)).json();
  expect(sameBrowser.participant.nickname).toBe(body.participant.nickname);
  expect(sameBrowser.session.answeredCount).toBe(1);
  expect(Date.parse(sameBrowser.session.serverNow) - Date.parse(sameBrowser.session.startedAt)).toBe(5000);

  const otherBrowser = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: ` ${body.recoveryCode.toLowerCase()} ` },
  });
  expect(otherBrowser.statusCode).toBe(200);
  const otherCookie = cookieFrom(otherBrowser);
  expect(otherCookie).not.toBe(cookie);
  const restored = (await current(otherCookie)).json();
  expect(restored.participant.nickname).toBe(body.participant.nickname);
  expect(restored.participant.departmentId).toBe('it');
  expect(restored.session.answeredCount).toBe(1);
  expect(restored.session.startedAt).toBe(sameBrowser.session.startedAt);
  expect(await prisma.participant.count()).toBe(1);
});

test('el cronómetro oficial sigue durante la desconexión y se congela al terminar', async () => {
  const { cookie } = await registeredCookie('Hugo');
  const started = await start(cookie);
  const startedAt = started.json().session.startedAt as string;
  clock.advance(45000);
  const afterGap = (await current(cookie)).json();
  expect(afterGap.session.startedAt).toBe(startedAt);
  expect(Date.parse(afterGap.session.serverNow) - Date.parse(afterGap.session.startedAt)).toBe(45000);

  clock.set(new Date(startedAt));
  const last = await playToEnd(cookie);
  const finished = (await app.inject({ method: 'GET', url: '/api/v1/game/result', headers: headers(cookie) })).json();
  expect(finished.session.status).toBe('COMPLETED');
  expect(finished.result.durationMs).toBe(15000);
  expect(finished.result.correctAnswers + finished.result.incorrectAnswers).toBe(15);

  clock.advance(60000);
  const later = (await app.inject({ method: 'GET', url: '/api/v1/game/result', headers: headers(cookie) })).json();
  expect(later.result.durationMs).toBe(finished.result.durationMs);
  expect(later.session.finishedAt).toBe(finished.session.finishedAt);

  const replay = await answer(cookie, last!.questionId, last!.optionId);
  expect(replay.statusCode).toBe(200);
  expect(await prisma.gameResult.count()).toBe(1);
  expect((await prisma.gameResult.findFirstOrThrow()).durationMs).toBe(15000);

  const restart = await start(cookie);
  expect(restart.statusCode).toBe(409);
  expect(restart.json().error.code).toBe('ALREADY_COMPLETED');
});

test('no acepta respuestas nuevas cuando la clasificatoria está cerrada', async () => {
  const { cookie } = await registeredCookie('Rita');
  await start(cookie);
  const state = (await current(cookie)).json();
  await prisma.event.update({ where: { id: 'event-demo-2026' }, data: { status: 'QUALIFYING_CLOSED' } });

  const rejected = await answer(cookie, state.question.id, state.question.options[0].id);
  expect(rejected.statusCode).toBe(403);
  expect(rejected.json().error.code).toBe('QUALIFYING_CLOSED');
  expect(await prisma.playerAnswer.count()).toBe(0);

  const registration = await register('Nora');
  expect(registration.statusCode).toBe(403);
  expect(registration.json().error.code).toBe('REGISTRATION_CLOSED');
});

test('editar el banco después de empezar no cambia la pregunta ni la respuesta correcta', async () => {
  const { cookie } = await registeredCookie('Inmutable');
  expect((await start(cookie)).statusCode).toBe(200);
  const before = (await current(cookie)).json();
  const questionId = before.question.id as string;
  const stored = await prisma.sessionQuestion.findFirstOrThrow({
    where: { questionId, session: { participant: { emailNormalized: 'inmutable@icmab.es' } } },
    include: { translations: true },
  });
  expect(stored.translations.map((item) => item.language).sort()).toEqual(['ca', 'en', 'es']);
  expect(before.question.options.map((option: { id: string }) => option.id).join(',')).toBe(stored.optionOrder);

  const live = await prisma.question.findUniqueOrThrow({
    where: { id: questionId },
    include: { translations: true },
  });
  const flipped = live.correctOptionId === 'a' ? 'b' : 'a';
  try {
    await prisma.question.update({
      where: { id: questionId },
      data: { correctOptionId: flipped, category: 'cambiada' },
    });
    for (const language of ['es', 'ca', 'en'] as const) {
      await prisma.questionTranslation.update({
        where: { questionId_language: { questionId, language } },
        data: { text: `MODIFICADA ${language}`, optionA: 'X', optionB: 'Y', optionC: 'Z' },
      });
    }

    const after = (await current(cookie)).json();
    expect(after.question.prompt).toBe(before.question.prompt);
    expect(after.question.category).toBe(before.question.category);
    expect(after.question.options).toEqual(before.question.options);

    const again = await prisma.sessionQuestion.findFirstOrThrow({
      where: { sessionId: stored.sessionId, position: stored.position },
      include: { translations: true },
    });
    expect(again.correctOptionId).toBe(stored.correctOptionId);
    expect(snapshotText(again.translations)).toEqual(snapshotText(stored.translations));

    const saved = await answer(cookie, questionId, stored.correctOptionId);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().revealed.isCorrect).toBe(true);
    expect(saved.json().revealed.correctOptionId).toBe(stored.correctOptionId);
    expect(stored.correctOptionId).not.toBe(flipped);
  } finally {
    await prisma.question.update({
      where: { id: questionId },
      data: { correctOptionId: live.correctOptionId, category: live.category },
    });
    for (const translation of live.translations) {
      await prisma.questionTranslation.update({
        where: { questionId_language: { questionId, language: translation.language } },
        data: {
          text: translation.text,
          optionA: translation.optionA,
          optionB: translation.optionB,
          optionC: translation.optionC,
        },
      });
    }
  }
});

test('un resultado ya guardado se puede consultar con la clasificatoria cerrada', async () => {
  const { cookie } = await registeredCookie('Vera');
  await start(cookie);
  await playToEnd(cookie);
  await prisma.event.update({ where: { id: 'event-demo-2026' }, data: { status: 'QUALIFYING_CLOSED' } });
  const result = await app.inject({ method: 'GET', url: '/api/v1/game/result', headers: headers(cookie) });
  expect(result.statusCode).toBe(200);
  expect(result.json().result.totalQuestions).toBe(15);
});
