import '../config/env.js';
import { io } from 'socket.io-client';
import { prisma } from '../plugins/prisma.js';
import { assertRankingTestDatabase } from '../modules/realtime/rankingSimulator.js';
import { flushRankingNow, scheduleRankingRefresh } from '../modules/realtime/rankingPublisher.js';
import { readRanking } from '../modules/realtime/rankingService.js';
import { nicknameKey } from '../utils/nickname.js';

const databaseUrl = process.env.DATABASE_URL ?? '';
assertRankingTestDatabase(databaseUrl);

const eventId = 'event-demo-2026';
const department = await prisma.department.findFirstOrThrow({ where: { eventId, slug: 'investigacion' } });
const stamp = Date.now().toString(36);
const names = [`sim${stamp}a`, `sim${stamp}b`, `sim${stamp}c`];

for (const [index, nickname] of names.entries()) {
  const id = `sim-${stamp}-${index}`;
  const correct = 10 - index;
  await prisma.participant.create({
    data: {
      id,
      eventId,
      nickname,
      nicknameNormalized: nicknameKey(nickname),
      departmentId: department.id,
      language: 'es',
      recoveryCodeHash: `sim-hash-${id}`,
    },
  });
  const finishedAt = new Date();
  await prisma.gameSession.create({
    data: {
      id: `s-${id}`,
      eventId,
      participantId: id,
      status: 'COMPLETED',
      startedAt: new Date(finishedAt.getTime() - (30_000 + index * 1000)),
      finishedAt,
    },
  });
  await prisma.gameResult.create({
    data: {
      sessionId: `s-${id}`,
      correctAnswers: correct,
      incorrectAnswers: 20 - correct,
      durationMs: 30_000 + index * 1000,
      completedAt: finishedAt,
    },
  });
}

scheduleRankingRefresh(eventId);
await flushRankingNow();
const board = await readRanking(eventId);
const found = board.completed.filter((row) => row.nickname.startsWith(`sim${stamp}`)).map((row) => row.nickname);
console.log(`Participantes de ensayo en la clasificación: ${found.join(', ')}`);
console.log(`Registrados ${board.stats.registered}, jugando ${board.stats.playing}, finalizados ${board.stats.completed}.`);

const baseUrl = process.env.RANKING_BASE_URL;
if (baseUrl) {
  const socket = io(baseUrl, { transports: ['websocket'], reconnection: false, timeout: 5000 });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('tiempo de conexión')), 8000);
    socket.on('connect', () => {
      socket.emit('ranking:subscribe', { eventId }, (ack: { ok?: boolean }) => {
        if (!ack?.ok) reject(new Error('suscripción rechazada'));
      });
    });
    socket.on('ranking:snapshot', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  console.log('Socket.IO recibió un snapshot del evento de ensayo.');
  socket.disconnect();
} else {
  console.log('Sin RANKING_BASE_URL no se abre Socket.IO. El ranking se ha leído desde PostgreSQL.');
}

await prisma.participant.deleteMany({ where: { id: { startsWith: `sim-${stamp}-` } } });
await prisma.$disconnect();
