import type { Server } from 'socket.io';
import type { FinalSnapshot } from '../../../../shared/final.js';

let io: Server | null = null;

export function finalRoom(eventId: string): string {
  return `event:${eventId}:final`;
}

export function bindFinalServer(server: Server | null): void {
  io = server;
}

export function emitFinal(snapshot: FinalSnapshot): void {
  if (!io) return;
  const room = finalRoom(snapshot.eventId);
  io.to(room).emit('final:state', snapshot);
  if (snapshot.status === 'QUESTION_ACTIVE') io.to(room).emit('final:question', snapshot);
  if (snapshot.status === 'QUESTION_CLOSED' || snapshot.status === 'BETWEEN_QUESTIONS') {
    io.to(room).emit('final:question-closed', snapshot);
    io.to(room).emit('final:ranking', snapshot.ranking);
  }
  if (snapshot.status === 'COMPLETED') io.to(room).emit('final:completed', snapshot);
}
