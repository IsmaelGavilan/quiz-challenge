import { RANKING_COALESCE_MS } from '../../../../shared/ranking.js';
import { prisma } from '../../plugins/prisma.js';
import { emitRanking } from './rankingHub.js';
import { rebuildRanking, resetRankingCache } from './rankingService.js';

/**
 * Las respuestas HTTP no esperan a esta consulta.
 * Las operaciones casi simultáneas se juntan y, como mucho,
 * se publica un snapshot completo cada RANKING_COALESCE_MS.
 * Así un arranque continuo de respuestas no lanza una consulta por jugador.
 */

let generation = 0;
const queued = new Set<string>();
let timer: NodeJS.Timeout | null = null;
let pumping: Promise<void> | null = null;

export function resetRankingPublisher(): void {
  generation += 1;
  queued.clear();
  if (timer) clearTimeout(timer);
  timer = null;
  resetRankingCache();
}

export function scheduleRankingRefresh(eventId: string): void {
  queued.add(eventId);
  arm(generation);
}

export async function scheduleRankingForParticipant(participantId: string): Promise<void> {
  const session = await prisma.gameSession.findUnique({
    where: { participantId },
    select: { eventId: true },
  });
  if (session) scheduleRankingRefresh(session.eventId);
}

export async function flushRankingNow(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const current = generation;
  if (pumping) await pumping;
  if (current !== generation) return;
  if (queued.size > 0) await runPump(current);
}

async function runPump(gen: number): Promise<void> {
  if (pumping) {
    await pumping;
    return;
  }
  pumping = pump(gen).finally(() => {
    pumping = null;
  });
  await pumping;
}

function arm(gen: number): void {
  if (timer || pumping || gen !== generation) return;
  timer = setTimeout(() => {
    timer = null;
    void runPump(gen).then(() => {
      if (gen === generation && queued.size > 0) arm(gen);
    });
  }, RANKING_COALESCE_MS);
  timer.unref();
}

async function pump(gen: number): Promise<void> {
  const ids = [...queued];
  queued.clear();
  for (const eventId of ids) {
    if (gen !== generation) return;
    try {
      const snapshot = await rebuildRanking(eventId);
      if (!snapshot || gen !== generation) return;
      emitRanking(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'error desconocido';
      console.error(`No se pudo publicar el ranking de ${eventId}: ${message}`);
    }
  }
}
