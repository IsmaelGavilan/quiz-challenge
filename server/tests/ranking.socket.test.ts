import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { RankingSnapshot } from '../../shared/ranking.js';
import { buildApp } from '../src/app/buildApp.js';
import { attachRealtime } from '../src/modules/realtime/socketServer.js';
import { flushRankingNow, resetRankingPublisher } from '../src/modules/realtime/rankingPublisher.js';
import { readRanking } from '../src/modules/realtime/rankingService.js';

let app: FastifyInstance;
let baseUrl = '';
const EVENT = 'event-demo-2026';

beforeAll(async () => {
  app = await buildApp({ logger: false });
  await app.ready();
  attachRealtime(app);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await app.close();
});

function headers(cookie?: string) {
  return {
    'x-quiz-client': 'web',
    'content-type': 'application/json',
    ...(cookie ? { cookie: `qc_session=${cookie}` } : {}),
  };
}

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers['set-cookie'];
  const line = Array.isArray(raw) ? raw.join(';') : typeof raw === 'string' ? raw : '';
  const match = line.match(/qc_session=([^;]+)/);
  if (!match?.[1]) throw new Error('Falta la cookie de jugador');
  return decodeURIComponent(match[1]);
}

async function register(label: string): Promise<{ cookie: string; nickname: string }> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: headers(),
    payload: { email: `${label}@icmab.es`, departmentId: 'investigacion', language: 'es' },
  });
  expect(response.statusCode).toBe(201);
  return { cookie: cookieFrom(response), nickname: response.json().participant.nickname as string };
}

function openClient(reconnection: boolean): Promise<Socket> {
  const socket = io(baseUrl, {
    transports: ['websocket'],
    reconnection,
    reconnectionDelay: 50,
    reconnectionDelayMax: 100,
    timeout: 5000,
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('sin conexión')), 8000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function subscribe(socket: Socket, eventId: string): Promise<RankingSnapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('sin snapshot')), 8000);
    socket.once('ranking:snapshot', (snapshot: RankingSnapshot) => {
      clearTimeout(timer);
      resolve(snapshot);
    });
    socket.emit('ranking:subscribe', { eventId }, (ack: { ok?: boolean; error?: string }) => {
      if (!ack?.ok) {
        clearTimeout(timer);
        reject(new Error(ack?.error ?? 'suscripción rechazada'));
      }
    });
  });
}

test('rechaza un evento que no es el activo y acepta el evento actual', async () => {
  const socket = await openClient(false);
  const denied = await new Promise<{ ok?: boolean; error?: string }>((resolve) => {
    socket.emit('ranking:subscribe', { eventId: 'event-other' }, resolve);
  });
  expect(denied).toEqual({ ok: false, error: 'FORBIDDEN' });
  const snapshot = await subscribe(socket, EVENT);
  expect(snapshot.eventId).toBe(EVENT);
  expect(JSON.stringify(snapshot)).not.toMatch(/recovery|password|tokenHash|correctOption/i);
  socket.disconnect();
});

test('una respuesta actualiza a todos los clientes y un fallo no publica un acierto', async () => {
  const first = await openClient(false);
  const second = await openClient(false);
  await subscribe(first, EVENT);
  await subscribe(second, EVENT);
  const before = await readRanking(EVENT);

  const failed = await app.inject({
    method: 'POST',
    url: '/api/v1/game/answer',
    headers: headers(),
    payload: { questionId: 'no-existe', optionId: 'a' },
  });
  expect(failed.statusCode).toBe(401);
  await new Promise((resolve) => setTimeout(resolve, 350));
  expect((await readRanking(EVENT)).version).toBe(before.version);

  const { cookie, nickname } = await register('Nerea');
  await app.inject({ method: 'POST', url: '/api/v1/game/start', headers: headers(cookie), payload: {} });
  const state = await app.inject({ method: 'GET', url: '/api/v1/game/current', headers: headers(cookie) });
  const body = state.json() as { question: { id: string; options: { id: string }[] } };
  await flushRankingNow();
  const updates: RankingSnapshot[] = [];
  first.on('ranking:snapshot', (snapshot: RankingSnapshot) => updates.push(snapshot));
  second.on('ranking:snapshot', (snapshot: RankingSnapshot) => updates.push(snapshot));

  const answered = await app.inject({
    method: 'POST',
    url: '/api/v1/game/answer',
    headers: headers(cookie),
    payload: { questionId: body.question.id, optionId: body.question.options[0]?.id },
  });
  expect(answered.statusCode).toBe(200);
  await waitFor(() =>
    updates.filter((item) => item.live.some((row) => row.nickname === nickname && row.answeredCount === 1)).length >= 2,
  );
  const answeredBoards = updates.filter((item) => item.live.some((row) => row.nickname === nickname && row.answeredCount === 1));
  expect(new Set(answeredBoards.map((item) => item.version)).size).toBe(1);
  const duplicate = await app.inject({
    method: 'POST',
    url: '/api/v1/game/answer',
    headers: headers(cookie),
    payload: { questionId: body.question.id, optionId: body.question.options[0]?.id },
  });
  expect(duplicate.statusCode).toBe(200);
  await new Promise((resolve) => setTimeout(resolve, 400));
  const counts = updates
    .map((item) => item.live.find((row) => row.nickname === nickname)?.answeredCount)
    .filter((count): count is number => count !== undefined);
  expect(Math.max(...counts)).toBe(1);
  expect(counts.at(-1)).toBe(1);
  first.disconnect();
  second.disconnect();
});

test('al reiniciar el servidor el cliente recibe el ranking reconstruido', async () => {
  await register('Olga');
  const socket = io(baseUrl, {
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 40,
    reconnectionDelayMax: 80,
    timeout: 5000,
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('sin conexión')), 8000);
    socket.on('connect', () => {
      socket.emit('ranking:subscribe', { eventId: EVENT });
    });
    socket.on('ranking:snapshot', () => {
      clearTimeout(timer);
      resolve();
    });
  });

  const port = new URL(baseUrl).port;
  const seen: RankingSnapshot[] = [];
  socket.on('ranking:snapshot', (snapshot: RankingSnapshot) => seen.push(snapshot));
  await app.close();
  resetRankingPublisher();
  app = await buildApp({ logger: false });
  await app.ready();
  attachRealtime(app);
  await app.listen({ port: Number(port), host: '127.0.0.1' });
  socket.connect();
  await waitFor(() => seen.some((item) => item.live.some((row) => row.nickname === 'Olga') || item.stats.registered > 0));
  const latest = seen.at(-1);
  expect(latest?.eventId).toBe(EVENT);
  expect(latest?.stats.registered).toBeGreaterThan(0);
  socket.disconnect();
});

async function waitFor(ready: () => boolean): Promise<void> {
  const start = Date.now();
  while (!ready()) {
    if (Date.now() - start > 8000) throw new Error('el ranking no llegó a tiempo');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
