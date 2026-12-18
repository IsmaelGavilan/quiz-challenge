import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { clientIp } from '../middleware/clientIp.js';
import { AppError } from '../utils/errors.js';
import { assertPermission, clearAdminCookie, requireAdmin, setAdminCookie, ADMIN_COOKIE } from '../modules/admin/access.js';
import { activateAdmin, changeAdminPassword, loginAdmin, logoutAdmin, toProfile } from '../modules/admin/adminAuth.js';
import { createAdmin, deactivateAdmin, listAdmins, updateAdmin } from '../modules/admin/adminUsers.js';
import { archiveQuestion, createQuestion, duplicateQuestion, getQuestion, listQuestions, publishQuestion, updateQuestion } from '../modules/admin/questionBank.js';
import {
  correctParticipant,
  deleteParticipant,
  reissueRecoveryCode,
  createCategory,
  createDepartment,
  currentEventId,
  dashboard,
  getEventAdmin,
  getParticipant,
  listAdminDepartments,
  listAudit,
  listCategories,
  listFinalSelection,
  listParticipants,
  saveFinalSelection,
  transitionEvent,
  updateCategory,
  updateDepartment,
  updateEventConfig,
} from '../modules/admin/catalog.js';
import { prisma } from '../plugins/prisma.js';
import { flushRankingNow } from '../modules/realtime/rankingPublisher.js';
import { readAdminRanking, readRanking } from '../modules/realtime/rankingService.js';
import {
  confirmFinalists,
  finishFinal,
  nextFinalQuestion,
  prepareFinal,
  proposeFinalists,
  readAdminFinal,
  resetEntireGame,
  resetFinalKeepParticipants,
  showFinalResults,
  startFinal,
} from '../modules/final/finalService.js';

const translation = z.object({
  text: z.string().max(2000),
  optionA: z.string().max(500),
  optionB: z.string().max(500),
  optionC: z.string().max(500),
});

const questionBody = z.object({
  categoryId: z.string().min(1).max(80),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  phase: z.enum(['qualifying', 'final']),
  status: z.enum(['draft', 'published']).optional(),
  correctOptionId: z.enum(['a', 'b', 'c']),
  translations: z.object({ es: translation, ca: translation, en: translation }),
});

export async function registerAdminRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/admin/auth/login', async (request, reply) => {
    const body = parse(z.object({ username: z.string().max(80), password: z.string().max(200) }), request.body);
    const result = await loginAdmin(body.username, body.password, clientIp(request));
    setAdminCookie(reply, result.token);
    return result.profile;
  });

  app.post('/api/v1/admin/auth/logout', async (request, reply) => {
    await logoutAdmin(request.cookies[ADMIN_COOKIE], clientIp(request));
    clearAdminCookie(reply);
    return reply.code(204).send();
  });

  app.get('/api/v1/admin/auth/me', async (request) => {
    const actor = await requireAdmin(request);
    const user = await prisma.adminUser.findUniqueOrThrow({ where: { id: actor.id } });
    return toProfile(user);
  });

  app.post('/api/v1/admin/auth/change-password', async (request, reply) => {
    const actor = await requireAdmin(request);
    const body = parse(
      z.object({ currentPassword: z.string().max(200), newPassword: z.string().max(200) }),
      request.body,
    );
    const token = await changeAdminPassword(actor.id, body.currentPassword, body.newPassword, clientIp(request));
    setAdminCookie(reply, token);
    return { ok: true };
  });

  app.post('/api/v1/admin/auth/activate', async (request) => {
    const body = parse(z.object({ token: z.string().min(20).max(200), password: z.string().max(200) }), request.body);
    await activateAdmin(body.token, body.password, clientIp(request));
    return { ok: true };
  });

  app.get('/api/v1/admin/users', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'admins.manage');
    return listAdmins();
  });

  app.post('/api/v1/admin/users', async (request, reply) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'admins.manage');
    const body = parse(z.object({ username: z.string().max(40), role: z.enum(['SUPER_ADMIN', 'ADMIN']) }), request.body);
    const created = await createAdmin({ actorId: actor.id, username: body.username, role: body.role, ip: clientIp(request) });
    return reply.code(201).send(created);
  });

  app.patch('/api/v1/admin/users/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'admins.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(z.object({ role: z.enum(['SUPER_ADMIN', 'ADMIN']).optional(), isActive: z.boolean().optional() }), request.body);
    return updateAdmin({
      actorId: actor.id,
      actorRole: actor.role,
      userId: params.id,
      role: body.role,
      isActive: body.isActive,
      ip: clientIp(request),
    });
  });

  app.post('/api/v1/admin/users/:id/deactivate', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'admins.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return deactivateAdmin(actor.id, params.id, clientIp(request));
  });

  app.get('/api/v1/admin/dashboard', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'events.read');
    return dashboard(await currentEventId());
  });

  app.get('/api/v1/admin/questions', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const query = parse(listQuery, request.query);
    return listQuestions({ eventId: await currentEventId(), ...query });
  });

  app.post('/api/v1/admin/questions', async (request, reply) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const body = parse(questionBody, request.body);
    const created = await createQuestion({ ...body, eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
    return reply.code(201).send(created);
  });

  app.get('/api/v1/admin/questions/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return getQuestion(await currentEventId(), params.id);
  });

  app.patch('/api/v1/admin/questions/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(questionBody, request.body);
    return updateQuestion({ ...body, id: params.id, eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
  });

  app.post('/api/v1/admin/questions/:id/publish', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return publishQuestion(await currentEventId(), params.id, actor.id, clientIp(request));
  });

  app.post('/api/v1/admin/questions/:id/archive', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return archiveQuestion(await currentEventId(), params.id, actor.id, clientIp(request));
  });

  app.post('/api/v1/admin/questions/:id/duplicate', async (request, reply) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const created = await duplicateQuestion(await currentEventId(), params.id, actor.id, clientIp(request));
    return reply.code(201).send(created);
  });

  app.get('/api/v1/admin/categories', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    return listCategories(await currentEventId());
  });

  app.post('/api/v1/admin/categories', async (request, reply) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const body = parse(z.object({ name: z.string().max(60) }), request.body);
    const created = await createCategory({ eventId: await currentEventId(), name: body.name, actorId: actor.id, ip: clientIp(request) });
    return reply.code(201).send(created);
  });

  app.patch('/api/v1/admin/categories/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(z.object({ name: z.string().max(60).optional(), isActive: z.boolean().optional() }), request.body);
    return updateCategory({ eventId: await currentEventId(), id: params.id, ...body, actorId: actor.id, ip: clientIp(request) });
  });

  app.get('/api/v1/admin/departments', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'departments.manage');
    return listAdminDepartments(await currentEventId());
  });

  app.post('/api/v1/admin/departments', async (request, reply) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'departments.manage');
    const body = parse(z.object({ name: z.string().max(60), slug: z.string().max(40).optional() }), request.body);
    const created = await createDepartment({
      eventId: await currentEventId(),
      name: body.name,
      slug: body.slug,
      actorId: actor.id,
      ip: clientIp(request),
    });
    return reply.code(201).send(created);
  });

  app.patch('/api/v1/admin/departments/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'departments.manage');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(z.object({ name: z.string().max(60).optional(), isActive: z.boolean().optional() }), request.body);
    return updateDepartment({ eventId: await currentEventId(), id: params.id, ...body, actorId: actor.id, ip: clientIp(request) });
  });

  app.get('/api/v1/admin/participants', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'participants.read');
    const query = parse(
      listQuery.extend({
        departmentId: z.string().max(80).optional(),
        status: z.enum(['REGISTERED', 'IN_PROGRESS', 'COMPLETED']).optional(),
        sort: z.enum(['createdAt', 'nickname', 'correct']).default('createdAt'),
      }),
      request.query,
    );
    return listParticipants({ eventId: await currentEventId(), ...query });
  });

  app.get('/api/v1/admin/participants/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'participants.read');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return getParticipant(await currentEventId(), params.id);
  });

  app.patch('/api/v1/admin/participants/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'participants.correct');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(
      z.object({ nickname: z.string().max(40).optional(), departmentId: z.string().max(80).optional() }).strict(),
      request.body,
    );
    return correctParticipant({
      eventId: await currentEventId(),
      id: params.id,
      nickname: body.nickname,
      departmentId: body.departmentId,
      actorId: actor.id,
      ip: clientIp(request),
    });
  });

  app.post('/api/v1/admin/participants/:id/recovery-code', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'participants.reissueCode');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return reissueRecoveryCode({
      eventId: await currentEventId(),
      id: params.id,
      actorId: actor.id,
      ip: clientIp(request),
    });
  });

  app.delete('/api/v1/admin/participants/:id', async (request, reply) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'participants.delete');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    await deleteParticipant({
      eventId: await currentEventId(),
      id: params.id,
      actorId: actor.id,
      ip: clientIp(request),
    });
    return reply.code(204).send();
  });

  app.get('/api/v1/admin/events', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'events.read');
    return [await getEventAdmin(await currentEventId())];
  });

  app.get('/api/v1/admin/events/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'events.read');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return getEventAdmin(params.id);
  });

  app.patch('/api/v1/admin/events/:id', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'events.configure');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(
      z
        .object({
          name: z.string().min(2).max(120).optional(),
          description: z.string().max(2000).optional(),
          numberOfQuestions: z.number().int().min(1).max(100).optional(),
          numberOfFinalQuestions: z.number().int().min(1).max(50).optional(),
          numberOfFinalists: z.number().int().min(1).max(100).optional(),
          languages: z.array(z.enum(['es', 'ca', 'en'])).min(1).max(3).optional(),
        })
        .strict(),
      request.body,
    );
    return updateEventConfig({ eventId: params.id, actorId: actor.id, ip: clientIp(request), ...body });
  });

  app.post('/api/v1/admin/events/:id/transition', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'events.transition');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    const body = parse(
      z.object({ to: z.enum(['REGISTRATION_OPEN', 'QUALIFYING_ACTIVE', 'QUALIFYING_CLOSED']) }),
      request.body,
    );
    return transitionEvent({ eventId: params.id, to: body.to, actorId: actor.id, ip: clientIp(request) });
  });

  app.post('/api/v1/admin/events/:id/reset-game', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'events.transition');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    await resetEntireGame({ eventId: params.id, actorId: actor.id, ip: clientIp(request) });
    return getEventAdmin(params.id);
  });

  app.post('/api/v1/admin/events/:id/reset-final', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    const params = parse(z.object({ id: z.string().min(1) }), request.params);
    return resetFinalKeepParticipants({ eventId: params.id, actorId: actor.id, ip: clientIp(request) });
  });

  app.get('/api/v1/admin/audit-logs', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'audit.read');
    const query = parse(z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }), request.query);
    return listAudit(query.page, query.pageSize);
  });

  app.get('/api/v1/admin/ranking', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'results.read');
    await flushRankingNow();
    return readAdminRanking(await currentEventId());
  });

  app.get('/api/v1/admin/final-selection', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    return listFinalSelection(await currentEventId());
  });

  app.put('/api/v1/admin/final-selection', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'questions.manage');
    const body = parse(z.object({ questionIds: z.array(z.string().min(1).max(80)).max(50) }), request.body);
    return saveFinalSelection({
      eventId: await currentEventId(),
      questionIds: body.questionIds,
      actorId: actor.id,
      ip: clientIp(request),
    });
  });

  app.get('/api/v1/admin/final/proposal', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return proposeFinalists(await currentEventId());
  });

  app.post('/api/v1/admin/final/finalists', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return confirmFinalists({ eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
  });

  app.get('/api/v1/admin/final/control', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return readAdminFinal(await currentEventId());
  });

  app.post('/api/v1/admin/final/prepare', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    const body = parse(z.object({ questionTimeSeconds: z.number().int() }), request.body);
    return prepareFinal({
      eventId: await currentEventId(),
      questionTimeMs: body.questionTimeSeconds * 1000,
      actorId: actor.id,
      ip: clientIp(request),
    });
  });

  app.post('/api/v1/admin/final/start', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return startFinal({ eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
  });

  app.post('/api/v1/admin/final/results', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return showFinalResults({ eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
  });

  app.post('/api/v1/admin/final/next', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return nextFinalQuestion({ eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
  });

  app.post('/api/v1/admin/final/finish', async (request) => {
    const actor = await requireAdmin(request);
    assertPermission(actor, 'final.control');
    return finishFinal({ eventId: await currentEventId(), actorId: actor.id, ip: clientIp(request) });
  });

  app.get('/api/v1/ranking', async () => {
    await flushRankingNow();
    return readRanking(await currentEventId());
  });

  app.get('/api/v1/ranking/stats', async () => {
    await flushRankingNow();
    const board = await readRanking(await currentEventId());
    return {
      version: board.version,
      instanceId: board.instanceId,
      eventId: board.eventId,
      eventStatus: board.eventStatus,
      generatedAt: board.generatedAt,
      stats: board.stats,
    };
  });
}

const listQuery = z.object({
  q: z.string().max(80).optional(),
  categoryId: z.string().max(80).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  phase: z.enum(['qualifying', 'final']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  sort: z.enum(['updatedAt', 'difficulty', 'status', 'phase']).default('updatedAt'),
  direction: z.enum(['asc', 'desc']).default('desc'),
});

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) throw new AppError(400, 'VALIDATION', 'Datos no válidos.');
  return result.data;
}
