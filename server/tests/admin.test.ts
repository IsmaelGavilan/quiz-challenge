import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/app/buildApp.js';
import { hashPassword } from '../src/modules/admin/passwords.js';
import { prisma } from '../src/plugins/prisma.js';

const PASSWORD = 'Correct-horse-battery';
const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ logger: false });
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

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

async function createSuper(username = 'superadmin') {
  await prisma.adminUser.create({
    data: {
      username,
      usernameNormalized: username,
      passwordHash: await hashPassword(PASSWORD),
      role: 'SUPER_ADMIN',
      isActive: true,
    },
  });
}

async function login(username = 'superadmin', password = PASSWORD) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: headers(),
    payload: { username, password },
  });
}

async function superCookie() {
  await createSuper();
  const response = await login();
  expect(response.statusCode).toBe(200);
  return cookieFrom(response, 'qc_admin');
}

function blank() {
  return { text: '', optionA: '', optionB: '', optionC: '' };
}

function filled(text: string) {
  return { text, optionA: 'Uno', optionB: 'Dos', optionC: 'Tres' };
}

async function categoryId() {
  const category = await prisma.category.findFirstOrThrow({ where: { eventId: 'event-demo-2026', isActive: true } });
  return category.id;
}

test('login válido, contraseña incorrecta y usuario inexistente responden de forma segura', async () => {
  await createSuper();
  const ok = await login();
  expect(ok.statusCode).toBe(200);
  expect(ok.json()).toMatchObject({ username: 'superadmin', role: 'SUPER_ADMIN' });
  expect(JSON.stringify(ok.json())).not.toContain('passwordHash');

  const bad = await login('superadmin', 'not-the-password');
  const missing = await login('nobody-here', PASSWORD);
  expect(bad.statusCode).toBe(401);
  expect(missing.statusCode).toBe(401);
  expect(bad.json().error.code).toBe('INVALID_CREDENTIALS');
  expect(missing.json()).toEqual(bad.json());
});

test('una cuenta desactivada no entra y el mensaje no revela el motivo', async () => {
  await createSuper('disabled-admin');
  await prisma.adminUser.update({ where: { usernameNormalized: 'disabled-admin' }, data: { isActive: false } });
  const disabled = await login('disabled-admin', PASSWORD);
  const missing = await login('nobody-here', PASSWORD);
  expect(disabled.statusCode).toBe(401);
  expect(disabled.json()).toEqual(missing.json());
});

test('logout revoca la sesión y una sesión caducada no sirve', async () => {
  const cookie = await superCookie();
  const out = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/logout', headers: headers(cookie), payload: {} });
  expect(out.statusCode).toBe(204);
  const again = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: headers(cookie) });
  expect(again.statusCode).toBe(401);

  const freshLogin = await login();
  expect(freshLogin.statusCode).toBe(200);
  const fresh = cookieFrom(freshLogin, 'qc_admin');
  await prisma.adminSession.updateMany({ data: { idleExpiresAt: new Date('2000-01-01T00:00:00.000Z') } });
  const expired = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: headers(fresh) });
  expect(expired.statusCode).toBe(401);
});

test('la cookie de jugador no autoriza el panel y el cierre admin no cierra la partida', async () => {
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'jugadoradmin@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  expect(registered.statusCode).toBe(201);
  const player = cookieFrom(registered, 'qc_session');
  const asAdmin = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: headers(player, 'qc_session') });
  expect(asAdmin.statusCode).toBe(401);

  const admin = await superCookie();
  const both = { ...headers(), cookie: `qc_session=${player}; qc_admin=${admin}` };
  const logout = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/logout', headers: both, payload: {} });
  expect(logout.statusCode).toBe(204);
  const stillPlaying = await app.inject({
    method: 'GET',
    url: '/api/v1/sessions/me',
    headers: { ...headers(), cookie: `qc_session=${player}` },
  });
  expect(stillPlaying.statusCode).toBe(200);
  expect(stillPlaying.json().participant.nickname).toBe(registered.json().participant.nickname);
});

test('el login exige la cabecera CSRF y limita los intentos fallidos', async () => {
  const csrf = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { 'content-type': 'application/json' },
    payload: { username: 'superadmin', password: PASSWORD },
  });
  expect(csrf.statusCode).toBe(403);
  expect(csrf.json().error.code).toBe('CSRF');

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const failed = await login('superadmin', 'wrong-password-value');
    expect(failed.statusCode).toBe(401);
  }
  const limited = await login('superadmin', 'wrong-password-value');
  expect(limited.statusCode).toBe(429);
  expect(limited.json().error.code).toBe('RATE_LIMITED');
});

test('solo SUPER_ADMIN crea administradores y nadie desactiva al último superadministrador', async () => {
  const cookie = await superCookie();
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/users',
    headers: headers(cookie),
    payload: { username: 'editor', role: 'ADMIN' },
  });
  expect(created.statusCode).toBe(201);
  const token = created.json().activationToken as string;
  expect(token.length).toBeGreaterThan(20);
  expect(JSON.stringify(created.json())).not.toContain('passwordHash');

  const activated = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/activate',
    headers: headers(),
    payload: { token, password: 'Editor-password-1' },
  });
  expect(activated.statusCode).toBe(200);
  const editorLogin = await login('editor', 'Editor-password-1');
  expect(editorLogin.statusCode).toBe(200);
  const editor = cookieFrom(editorLogin, 'qc_admin');
  const denied = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/users',
    headers: headers(editor),
    payload: { username: 'otro', role: 'ADMIN' },
  });
  expect(denied.statusCode).toBe(403);

  const roleDenied = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/users/${created.json().user.id}`,
    headers: headers(editor),
    payload: { role: 'SUPER_ADMIN' },
  });
  expect(roleDenied.statusCode).toBe(403);

  const self = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: headers(cookie) });
  const ownRole = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/users/${self.json().id}`,
    headers: headers(cookie),
    payload: { role: 'ADMIN' },
  });
  expect(ownRole.statusCode).toBe(403);

  const last = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/users/${self.json().id}/deactivate`,
    headers: headers(cookie),
    payload: {},
  });
  expect(last.statusCode).toBe(409);
  expect(last.json().error.code).toBe('LAST_SUPER_ADMIN');
});

test('crear, traducir, rechazar una publicación incompleta, publicar y archivar', async () => {
  const cookie = await superCookie();
  const category = await categoryId();
  const draft = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/questions',
    headers: headers(cookie),
    payload: {
      categoryId: category,
      difficulty: 'easy',
      phase: 'qualifying',
      status: 'draft',
      correctOptionId: 'b',
      translations: { es: filled('Pregunta de prueba'), ca: blank(), en: blank() },
    },
  });
  expect(draft.statusCode).toBe(201);
  expect(draft.json().status).toBe('draft');
  const id = draft.json().id as string;

  const edited = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/questions/${id}`,
    headers: headers(cookie),
    payload: {
      categoryId: category,
      difficulty: 'medium',
      phase: 'qualifying',
      status: 'draft',
      correctOptionId: 'a',
      translations: { es: filled('Pregunta editada'), ca: filled('Pregunta en català'), en: blank() },
    },
  });
  expect(edited.statusCode).toBe(200);
  expect(edited.json().translations.ca.text).toBe('Pregunta en català');

  const rejected = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/questions/${id}/publish`,
    headers: headers(cookie),
    payload: {},
  });
  expect(rejected.statusCode).toBe(400);
  expect(rejected.json().error.code).toBe('INCOMPLETE_QUESTION');

  const complete = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/questions/${id}`,
    headers: headers(cookie),
    payload: {
      categoryId: category,
      difficulty: 'medium',
      phase: 'qualifying',
      status: 'draft',
      correctOptionId: 'a',
      translations: { es: filled('Pregunta editada'), ca: filled('Pregunta en català'), en: filled('Edited question') },
    },
  });
  expect(complete.statusCode).toBe(200);
  const published = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/questions/${id}/publish`,
    headers: headers(cookie),
    payload: {},
  });
  expect(published.statusCode).toBe(200);
  expect(published.json().status).toBe('published');

  const archived = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/questions/${id}/archive`,
    headers: headers(cookie),
    payload: {},
  });
  expect(archived.statusCode).toBe(200);
  expect(archived.json().status).toBe('archived');
});

test('editar una pregunta no cambia una partida ya empezada y el seed no pisa el texto', async () => {
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'snapshotadmin@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  const player = cookieFrom(registered, 'qc_session');
  const started = await app.inject({ method: 'POST', url: '/api/v1/game/start', headers: headers(player, 'qc_session'), payload: {} });
  expect(started.statusCode).toBe(200);
  const questionId = started.json().question.id as string;
  const before = await prisma.sessionQuestionTranslation.findMany({ where: { sessionQuestion: { questionId } } });
  const cookie = await superCookie();
  const category = await categoryId();
  const updated = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/questions/${questionId}`,
    headers: headers(cookie),
    payload: {
      categoryId: category,
      difficulty: 'hard',
      phase: 'qualifying',
      status: 'published',
      correctOptionId: 'c',
      translations: { es: filled('Texto nuevo que no debe verse'), ca: filled('Text nou'), en: filled('New text') },
    },
  });
  expect(updated.statusCode).toBe(200);
  const after = await prisma.sessionQuestionTranslation.findMany({ where: { sessionQuestion: { questionId } } });
  expect(after.map((row) => row.text).sort()).toEqual(before.map((row) => row.text).sort());
  const current = await app.inject({ method: 'GET', url: '/api/v1/game/current', headers: headers(player, 'qc_session') });
  expect(current.json().question.prompt).not.toBe('Texto nuevo que no debe verse');

  await prisma.questionTranslation.update({
    where: { questionId_language: { questionId: 'q-001', language: 'es' } },
    data: { text: 'Texto conservado por el administrador' },
  });
  execSync('npx tsx prisma/seed.ts', {
    cwd: serverRoot,
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'pipe',
  });
  const kept = await prisma.questionTranslation.findUniqueOrThrow({
    where: { questionId_language: { questionId: 'q-001', language: 'es' } },
  });
  expect(kept.text).toBe('Texto conservado por el administrador');
});

test('departamentos: alta, código reutilizable en otro evento, duplicado rechazado y baja sin borrar historial', async () => {
  const cookie = await superCookie();
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/departments',
    headers: headers(cookie),
    payload: { name: 'Legal', slug: 'legal' },
  });
  expect(created.statusCode).toBe(201);
  const duplicate = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/departments',
    headers: headers(cookie),
    payload: { name: 'Legal otro', slug: 'legal' },
  });
  expect(duplicate.statusCode).toBe(409);

  const other = await prisma.event.create({
    data: {
      id: 'event-other-test',
      name: 'Otro evento',
      status: 'DRAFT',
      numberOfQuestions: 20,
      numberOfFinalQuestions: 10,
      numberOfFinalists: 10,
      languages: 'es,ca,en',
    },
  });
  const reused = await prisma.department.create({
    data: { eventId: other.id, slug: 'legal', name: 'Legal', isActive: true },
  });
  expect(reused.slug).toBe('legal');

  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'deptohist@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  expect(registered.statusCode).toBe(201);
  const it = await prisma.department.findFirstOrThrow({ where: { eventId: 'event-demo-2026', slug: 'investigacion' } });
  const off = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/departments/${it.id}`,
    headers: headers(cookie),
    payload: { isActive: false },
  });
  expect(off.statusCode).toBe(200);
  const still = await prisma.participant.findFirst({ where: { emailNormalized: 'deptohist@icmab.es' } });
  expect(still?.departmentId).toBe(it.id);
});

test('participantes reales, corrección de apodo y bloqueo de resultados oficiales', async () => {
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'nuriareal@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  const player = cookieFrom(registered, 'qc_session');
  await app.inject({ method: 'POST', url: '/api/v1/game/start', headers: headers(player, 'qc_session'), payload: {} });
  const cookie = await superCookie();
  const list = await app.inject({ method: 'GET', url: '/api/v1/admin/participants?q=nuriareal@icmab.es', headers: headers(cookie) });
  expect(list.statusCode).toBe(200);
  expect(list.json().items[0].email).toBe('nuriareal@icmab.es');
  expect(list.json().items[0].nickname).toMatch(/^\p{L}+ \d{2}$/u);
  const id = list.json().items[0].id as string;

  const renamed = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/participants/${id}`,
    headers: headers(cookie),
    payload: { nickname: 'NuriaCorregida' },
  });
  expect(renamed.statusCode).toBe(200);
  expect(renamed.json().nickname).toBe('NuriaCorregida');

  await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'ocupado@icmab.es', departmentId: 'marketing', language: 'es' },
  });
  await prisma.participant.update({
    where: { eventId_emailNormalized: { eventId: 'event-demo-2026', emailNormalized: 'ocupado@icmab.es' } },
    data: { nickname: 'Ocupado', nicknameNormalized: 'ocupado' },
  });
  const taken = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/participants/${id}`,
    headers: headers(cookie),
    payload: { nickname: 'Ocupado' },
  });
  expect(taken.statusCode).toBe(409);

  const before = await prisma.gameSession.findFirstOrThrow({ where: { participantId: id }, include: { answers: true, result: true } });
  const tamper = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/participants/${id}`,
    headers: headers(cookie),
    payload: { nickname: 'NuriaCorregida', correctAnswers: 20, durationMs: 1 },
  });
  expect(tamper.statusCode).toBe(400);
  const after = await prisma.gameSession.findFirstOrThrow({ where: { participantId: id }, include: { answers: true, result: true } });
  expect(after.answers.length).toBe(before.answers.length);
  expect(after.result).toEqual(before.result);
  expect(after.startedAt?.toISOString()).toBe(before.startedAt?.toISOString());
});

test('configuración, apertura, cierre y transiciones inválidas de la clasificatoria', async () => {
  const cookie = await superCookie();
  const eventId = 'event-demo-2026';
  const rejected = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/events/${eventId}`,
    headers: headers(cookie),
    payload: { name: 'Evento de prueba', numberOfFinalists: 8 },
  });
  expect(rejected.statusCode).toBe(409);
  expect(rejected.json().error.code).toBe('RULES_LOCKED');
  const renamed = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/events/${eventId}`,
    headers: headers(cookie),
    payload: { name: 'Evento de prueba', numberOfFinalists: 20, numberOfFinalQuestions: 10 },
  });
  expect(renamed.statusCode).toBe(200);
  expect(renamed.json().name).toBe('Evento de prueba');
  expect(renamed.json().numberOfFinalists).toBe(20);
  expect(renamed.json().numberOfFinalQuestions).toBe(10);

  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'cierrequiz@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  const player = cookieFrom(registered, 'qc_session');
  const started = await app.inject({ method: 'POST', url: '/api/v1/game/start', headers: headers(player, 'qc_session'), payload: {} });
  const questionId = started.json().question.id as string;
  const locked = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/events/${eventId}`,
    headers: headers(cookie),
    payload: { numberOfQuestions: 10 },
  });
  expect(locked.statusCode).toBe(409);

  const opened = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${eventId}/transition`,
    headers: headers(cookie),
    payload: { to: 'QUALIFYING_CLOSED' },
  });
  expect(opened.statusCode).toBe(200);
  expect(opened.json().status).toBe('QUALIFYING_CLOSED');
  const answer = await app.inject({
    method: 'POST',
    url: '/api/v1/game/answer',
    headers: headers(player, 'qc_session'),
    payload: { questionId, optionId: 'a' },
  });
  expect(answer.statusCode).toBe(403);
  expect(answer.json().error.code).toBe('QUALIFYING_CLOSED');

  const reopened = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${eventId}/transition`,
    headers: headers(cookie),
    payload: { to: 'QUALIFYING_ACTIVE' },
  });
  expect(reopened.statusCode).toBe(200);
  expect(reopened.json().status).toBe('QUALIFYING_ACTIVE');
  expect(reopened.json().nextStatus).toBe('QUALIFYING_CLOSED');
  await prisma.event.update({ where: { id: eventId }, data: { status: 'FINAL_ACTIVE' } });
  const duringFinal = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${eventId}/transition`,
    headers: headers(cookie),
    payload: { to: 'QUALIFYING_ACTIVE' },
  });
  expect(duringFinal.statusCode).toBe(409);
  expect(duringFinal.json().error.code).toBe('INVALID_TRANSITION');

  await prisma.event.update({ where: { id: eventId }, data: { status: 'DRAFT' } });
  const registration = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${eventId}/transition`,
    headers: headers(cookie),
    payload: { to: 'REGISTRATION_OPEN' },
  });
  expect(registration.statusCode).toBe(200);
  const qualifying = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${eventId}/transition`,
    headers: headers(cookie),
    payload: { to: 'QUALIFYING_ACTIVE' },
  });
  expect(qualifying.statusCode).toBe(200);
  const skip = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/events/${eventId}/transition`,
    headers: headers(cookie),
    payload: { to: 'REGISTRATION_OPEN' },
  });
  expect(skip.statusCode).toBe(409);
});

test('la auditoría registra acciones y no guarda secretos', async () => {
  await createSuper();
  await login('superadmin', 'wrong-password-value');
  const cookie = cookieFrom(await login(), 'qc_admin');
  const logs = await app.inject({ method: 'GET', url: '/api/v1/admin/audit-logs', headers: headers(cookie) });
  expect(logs.statusCode).toBe(200);
  const body = JSON.stringify(logs.json());
  expect(body).toContain('LOGIN');
  expect(body).toContain('LOGIN_FAILED');
  expect(body).not.toContain(PASSWORD);
  expect(body).not.toContain('wrong-password-value');
  expect(body).not.toContain('passwordHash');
});

test('una pregunta elegida para la final no entra en el sorteo clasificatorio', async () => {
  const cookie = await superCookie();
  const question = await prisma.question.findFirstOrThrow({
    where: { eventId: 'event-demo-2026', status: 'published', phase: 'qualifying' },
  });
  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/final-selection',
    headers: headers(cookie),
    payload: { questionIds: [question.id] },
  });
  expect(saved.statusCode).toBe(200);
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'sinfinal@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  const player = cookieFrom(registered, 'qc_session');
  await app.inject({ method: 'POST', url: '/api/v1/game/start', headers: headers(player, 'qc_session'), payload: {} });
  const assigned = await prisma.sessionQuestion.findMany({
    where: { session: { participant: { emailNormalized: 'sinfinal@icmab.es' } } },
  });
  expect(assigned.map((row) => row.questionId)).not.toContain(question.id);
});

test('borrar participante libera el apodo y no borra a un finalista confirmado', async () => {
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'borrarme@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  expect(registered.statusCode).toBe(201);
  const created = await prisma.participant.findFirstOrThrow({ where: { emailNormalized: 'borrarme@icmab.es' } });
  const id = created.id;
  const cookie = await superCookie();
  const removed = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/participants/${id}`,
    headers: headers(cookie),
    payload: {},
  });
  expect(removed.statusCode).toBe(204);
  expect(await prisma.participant.findUnique({ where: { id } })).toBeNull();

  const again = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: 'borrarme@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  expect(again.statusCode).toBe(201);
  const kept = await prisma.participant.findFirstOrThrow({ where: { emailNormalized: 'borrarme@icmab.es' } });
  const keptId = kept.id;
  const round = await prisma.finalRound.create({
    data: { eventId: 'event-demo-2026', status: 'WAITING' },
  });
  await prisma.finalParticipant.create({
    data: { finalRoundId: round.id, participantId: keptId, qualifyingRank: 1, confirmedAt: new Date() },
  });
  const blocked = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/participants/${keptId}`,
    headers: headers(cookie),
    payload: {},
  });
  expect(blocked.statusCode).toBe(204);
  expect(await prisma.participant.findUnique({ where: { id: keptId } })).toBeNull();
  expect(await prisma.finalParticipant.count({ where: { participantId: keptId } })).toBe(0);
  const roundAfter = await prisma.finalRound.findUniqueOrThrow({ where: { eventId: 'event-demo-2026' } });
  expect(roundAfter.status).toBe('NOT_READY');
});

test('un código nuevo deja entrar al mismo participante y anula el anterior', async () => {
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(undefined, 'qc_session'),
    payload: { email: 'sincodigo@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  expect(registered.statusCode).toBe(201);
  const original = registered.json() as { recoveryCode: string; participant: { nickname: string } };
  const player = await prisma.participant.findFirstOrThrow({ where: { emailNormalized: 'sincodigo@icmab.es' } });
  const cookie = await superCookie();
  const issued = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/participants/${player.id}/recovery-code`,
    headers: headers(cookie),
    payload: {},
  });
  expect(issued.statusCode).toBe(200);
  const recoveryCode = issued.json().recoveryCode as string;
  expect(recoveryCode).toMatch(/^QZ-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}(?:-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}){2}$/);
  expect(recoveryCode).not.toBe(original.recoveryCode);
  expect(JSON.stringify(issued.json())).not.toContain('recoveryCodeHash');

  const oldCode = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: original.recoveryCode },
  });
  expect(oldCode.statusCode).toBe(401);

  const recovered = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: headers(),
    payload: { code: recoveryCode },
  });
  expect(recovered.statusCode).toBe(200);
  expect(recovered.json().participant.nickname).toBe(original.participant.nickname);
  expect(await prisma.participant.findUnique({ where: { id: player.id } })).not.toBeNull();

  await prisma.adminUser.create({
    data: {
      username: 'plain-admin',
      usernameNormalized: 'plain-admin',
      passwordHash: await hashPassword(PASSWORD),
      role: 'ADMIN',
      isActive: true,
    },
  });
  const plain = await login('plain-admin');
  expect(plain.statusCode).toBe(200);
  const denied = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/participants/${player.id}/recovery-code`,
    headers: headers(cookieFrom(plain, 'qc_admin')),
    payload: {},
  });
  expect(denied.statusCode).toBe(403);
});
