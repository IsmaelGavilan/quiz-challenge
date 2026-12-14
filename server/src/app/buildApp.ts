import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import Fastify, { type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { z } from 'zod';
import { appLoggerOptions } from './loggerOptions.js';
import { env, parseTrustedProxies } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { clientIp } from '../middleware/clientIp.js';
import { answerQuestion, advanceQuestion, playerState, setGameClock, startGame } from '../modules/game/gameService.js';
import { getCurrentEvent, listDepartments, toEventDto } from '../modules/events/eventService.js';
import { registerParticipant } from '../modules/participants/participantService.js';
import { assertRateLimit, assertRecoveryCodeLimit, recordRateLimit } from '../modules/sessions/rateLimit.js';
import {
  SESSION_COOKIE,
  createBrowserSession,
  deleteBrowserSession,
  participantIdFromToken,
  recoverParticipant,
  sessionCookieOptions,
} from '../modules/sessions/sessionService.js';
import type { Clock } from '../utils/clock.js';
import { AppError } from '../utils/errors.js';
import { hashRecoveryCode } from '../utils/recoveryCode.js';
import { registerAdminRoutes } from './adminRoutes.js';
import { answerFinal, readPlayerFinal, readPublicFinal } from '../modules/final/finalService.js';

const registerBody = z.object({
  email: z.string().max(120),
  departmentId: z.string().max(40),
  language: z.enum(['es', 'ca', 'en']),
});

const recoverBody = z.object({
  code: z.string().max(80),
});

const answerBody = z.object({
  questionId: z.string().min(1).max(80),
  optionId: z.enum(['a', 'b', 'c']),
});

export async function buildApp(options?: {
  clock?: Clock;
  logger?: FastifyServerOptions['logger'];
  trustedProxies?: string | false;
}) {
  if (options?.clock) setGameClock(options.clock);
  const app = Fastify({
    logger: appLoggerOptions(options?.logger),
    trustProxy: resolveTrustProxy(options?.trustedProxies),
  });

  await app.register(cors, {
    origin: env.CLIENT_ORIGIN,
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-Quiz-Client'],
  });
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  app.setErrorHandler(errorHandler);
  app.addHook('onRequest', async (request) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return;
    if (!request.url.startsWith('/api/')) return;
    if (request.headers['x-quiz-client'] !== 'web') {
      throw new AppError(403, 'CSRF', 'Solicitud rechazada.');
    }
  });

  app.get('/api/v1/health', async () => ({ ok: true }));

  app.get('/api/v1/events/current', async () => toEventDto(await getCurrentEvent()));
  app.get('/api/v1/departments', async () => listDepartments());

  app.post('/api/v1/participants/register', async (request, reply) => {
    const body = parseBody(registerBody, request.body);
    const ip = clientIp(request);
    await assertRateLimit('register', ip);
    await recordRateLimit('register', ip);
    const registered = await registerParticipant({
      email: body.email,
      departmentId: body.departmentId,
      language: body.language,
    });
    const token = await createBrowserSession(registered.participantId);
    setSessionCookie(reply, token);
    return reply.code(201).send({ ...registered.state, recoveryCode: registered.recoveryCode });
  });

  app.post('/api/v1/sessions/recover', async (request, reply) => {
    const body = parseBody(recoverBody, request.body);
    const ip = clientIp(request);
    await assertRateLimit('recover', ip);
    if (!body.code.trim()) throw new AppError(401, 'INVALID_CODE', 'El código no es válido.');
    await assertRecoveryCodeLimit(hashRecoveryCode(body.code, env.RECOVERY_CODE_PEPPER));
    const participantId = await recoverParticipant(body.code, ip);
    const token = await createBrowserSession(participantId);
    setSessionCookie(reply, token);
    return playerState(participantId);
  });

  app.get('/api/v1/sessions/me', async (request) => playerState(await requireParticipant(request)));

  app.post('/api/v1/sessions/logout', async (request, reply) => {
    await deleteBrowserSession(request.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.post('/api/v1/game/start', async (request) => startGame(await requireParticipant(request)));
  app.get('/api/v1/game/current', async (request) => playerState(await requireParticipant(request)));
  app.post('/api/v1/game/answer', async (request) => {
    const body = parseBody(answerBody, request.body);
    return answerQuestion(await requireParticipant(request), body.questionId, body.optionId);
  });
  app.post('/api/v1/game/advance', async (request) => advanceQuestion(await requireParticipant(request)));
  app.get('/api/v1/game/result', async (request) => {
    const state = await playerState(await requireParticipant(request));
    if (!state.result) throw new AppError(409, 'NOT_COMPLETED', 'La partida todavía no ha terminado.');
    return state;
  });

  app.get('/api/v1/final/live', async () => readPublicFinal());
  app.get('/api/v1/final/me', async (request) => readPlayerFinal(await requireParticipant(request)));
  app.post('/api/v1/final/answer', async (request) => {
    const body = parseBody(z.object({ finalQuestionId: z.string().min(1).max(80), optionId: z.enum(['a', 'b', 'c']) }), request.body);
    return answerFinal({ participantId: await requireParticipant(request), finalQuestionId: body.finalQuestionId, optionId: body.optionId });
  });

  await registerAdminRoutes(app);

  return app;
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw new AppError(400, 'VALIDATION', 'Datos no válidos.');
  return result.data;
}

async function requireParticipant(request: FastifyRequest): Promise<string> {
  const participantId = await participantIdFromToken(request.cookies[SESSION_COOKIE]);
  if (!participantId) throw new AppError(401, 'UNAUTHENTICATED', 'No hay sesión.');
  return participantId;
}

function setSessionCookie(reply: FastifyReply, token: string) {
  reply.setCookie(SESSION_COOKIE, token, sessionCookieOptions());
}

function resolveTrustProxy(override: string | false | undefined): false | string {
  if (override === undefined) return env.TRUSTED_PROXIES;
  if (override === false) return false;
  return parseTrustedProxies(override);
}
