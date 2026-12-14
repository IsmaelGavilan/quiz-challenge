import { randomUUID } from 'node:crypto';
import type { AdminRankingSnapshot, LiveRankingRow, OfficialRankingRow, RankingSnapshot, RankingWaitingRow, StandingRow } from '../../../../shared/ranking.js';
import { prisma } from '../../plugins/prisma.js';

/**
 * Una sola reconstrucción del ranking, compartida por HTTP y Socket.IO.
 * PostgreSQL es la fuente. Este módulo no acepta puntuaciones del cliente.
 */

interface CompletedSortable {
  participantId: string;
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  incorrectAnswers: number;
  durationMs: number;
  startedAt: Date;
  finishedAt: Date;
}

interface LiveSortable {
  participantId: string;
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  incorrectAnswers: number;
  answeredCount: number;
  startedAt: Date;
}

let instanceId = randomUUID();
let version = 0;
let epoch = 0;
const cache = new Map<string, RankingSnapshot>();

export function rankingInstanceId(): string {
  return instanceId;
}

export function resetRankingCache(): void {
  epoch += 1;
  instanceId = randomUUID();
  version = 0;
  cache.clear();
}

export function compareCompleted(left: CompletedSortable, right: CompletedSortable): number {
  if (right.correctAnswers !== left.correctAnswers) return right.correctAnswers - left.correctAnswers;
  if (left.durationMs !== right.durationMs) return left.durationMs - right.durationMs;
  const finished = left.finishedAt.getTime() - right.finishedAt.getTime();
  if (finished !== 0) return finished;
  return left.participantId < right.participantId ? -1 : left.participantId > right.participantId ? 1 : 0;
}

export function compareLive(left: LiveSortable, right: LiveSortable): number {
  if (right.correctAnswers !== left.correctAnswers) return right.correctAnswers - left.correctAnswers;
  if (right.answeredCount !== left.answeredCount) return right.answeredCount - left.answeredCount;
  const started = left.startedAt.getTime() - right.startedAt.getTime();
  if (started !== 0) return started;
  return left.participantId < right.participantId ? -1 : left.participantId > right.participantId ? 1 : 0;
}

export async function rebuildRanking(eventId: string): Promise<RankingSnapshot | null> {
  const seen = epoch;
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const sessions = await prisma.gameSession.findMany({
    where: { eventId },
    include: {
      participant: { include: { department: true } },
      result: true,
      answers: { select: { isCorrect: true } },
    },
  });

  const completed: CompletedSortable[] = [];
  const live: LiveSortable[] = [];
  const standings: StandingRow[] = [];
  let answeredTotal = 0;

  for (const session of sessions) {
    const departmentId = session.participant.department.slug;
    const departmentName = session.participant.department.name;
    if (session.status === 'COMPLETED' && session.result && session.finishedAt) {
      answeredTotal += session.result.correctAnswers + session.result.incorrectAnswers;
      const startedAt = session.startedAt ?? new Date(session.finishedAt.getTime() - session.result.durationMs);
      completed.push({
        participantId: session.participantId,
        nickname: session.participant.nickname,
        departmentId,
        departmentName,
        correctAnswers: session.result.correctAnswers,
        incorrectAnswers: session.result.incorrectAnswers,
        durationMs: session.result.durationMs,
        startedAt,
        finishedAt: session.finishedAt,
      });
      standings.push({
        nickname: session.participant.nickname,
        departmentId,
        departmentName,
        correctAnswers: session.result.correctAnswers,
        incorrectAnswers: session.result.incorrectAnswers,
        answeredCount: session.result.correctAnswers + session.result.incorrectAnswers,
        startedAt: startedAt.toISOString(),
        finishedAt: session.finishedAt.toISOString(),
        durationMs: session.result.durationMs,
        status: 'completed',
      });
      continue;
    }
    if (session.status === 'IN_PROGRESS' && session.startedAt) {
      const correctAnswers = session.answers.filter((answer) => answer.isCorrect).length;
      const answeredCount = session.answers.length;
      answeredTotal += answeredCount;
      const incorrectAnswers = Math.max(0, answeredCount - correctAnswers);
      live.push({
        participantId: session.participantId,
        nickname: session.participant.nickname,
        departmentId,
        departmentName,
        correctAnswers,
        incorrectAnswers,
        answeredCount,
        startedAt: session.startedAt,
      });
      standings.push({
        nickname: session.participant.nickname,
        departmentId,
        departmentName,
        correctAnswers,
        incorrectAnswers,
        answeredCount,
        startedAt: session.startedAt.toISOString(),
        finishedAt: null,
        durationMs: null,
        status: 'playing',
      });
    }
  }

  completed.sort(compareCompleted);
  live.sort(compareLive);

  const official: OfficialRankingRow[] = completed.map((row, index) => ({
    position: index + 1,
    nickname: row.nickname,
    departmentId: row.departmentId,
    departmentName: row.departmentName,
    correctAnswers: row.correctAnswers,
    incorrectAnswers: row.incorrectAnswers,
    answeredCount: row.correctAnswers + row.incorrectAnswers,
    durationMs: row.durationMs,
    status: 'completed',
  }));
  const playing: LiveRankingRow[] = live.map((row) => ({
    nickname: row.nickname,
    departmentId: row.departmentId,
    departmentName: row.departmentName,
    correctAnswers: row.correctAnswers,
    incorrectAnswers: row.incorrectAnswers,
    answeredCount: row.answeredCount,
    startedAt: row.startedAt.toISOString(),
    status: 'playing',
  }));

  const registered = sessions.length;
  const expected = registered * event.numberOfQuestions;
  if (seen !== epoch) return null;
  version += 1;
  const snapshot: RankingSnapshot = {
    version,
    instanceId,
    eventId,
    eventStatus: event.status,
    generatedAt: new Date().toISOString(),
    stats: {
      registered,
      playing: live.length,
      completed: official.length,
      progressPercent: expected === 0 ? 0 : Math.min(100, Math.round((answeredTotal * 100) / expected)),
      questionCount: event.numberOfQuestions,
    },
    standings,
    completed: official,
    live: playing,
  };
  cache.set(eventId, snapshot);
  return snapshot;
}

export function cachedRanking(eventId: string): RankingSnapshot | undefined {
  const snapshot = cache.get(eventId);
  if (!snapshot || snapshot.instanceId !== instanceId) return undefined;
  return snapshot;
}

export async function readRanking(eventId: string): Promise<RankingSnapshot> {
  const cached = cachedRanking(eventId);
  if (cached) return cached;
  const snapshot = (await rebuildRanking(eventId)) ?? (await rebuildRanking(eventId));
  if (!snapshot) throw new Error('El ranking se está reiniciando.');
  return snapshot;
}

export async function listWaiting(eventId: string): Promise<RankingWaitingRow[]> {
  const rows = await prisma.gameSession.findMany({
    where: { eventId, status: 'REGISTERED' },
    include: { participant: { include: { department: true } } },
    orderBy: { participant: { nickname: 'asc' } },
  });
  return rows.map((row) => ({
    nickname: row.participant.nickname,
    departmentId: row.participant.department.slug,
    departmentName: row.participant.department.name,
  }));
}

export async function readAdminRanking(eventId: string): Promise<AdminRankingSnapshot> {
  const [snapshot, waiting] = await Promise.all([readRanking(eventId), listWaiting(eventId)]);
  return { ...snapshot, waiting };
}
