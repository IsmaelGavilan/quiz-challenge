import type { Server } from 'socket.io';
import type { RankingSnapshot } from '../../../../shared/ranking.js';
import { rankingRoom, snapshotEvents } from './rankingEvents.js';

let io: Server | null = null;

export function bindRankingServer(server: Server | null): void {
  io = server;
}

export function emitRanking(snapshot: RankingSnapshot): void {
  if (!io) return;
  const room = rankingRoom(snapshot.eventId);
  const events = snapshotEvents(snapshot);
  io.to(room).emit('ranking:snapshot', events.snapshot);
  io.to(room).emit('ranking:updated', events.updated);
  io.to(room).emit('ranking:stats', events.stats);
  io.to(room).emit('event:status', events.status);
}
