const sockets = new Map<string, Set<string>>();
const participantBySocket = new Map<string, string>();

export function markFinalistPresent(participantId: string, socketId: string): void {
  const current = sockets.get(participantId) ?? new Set<string>();
  current.add(socketId);
  sockets.set(participantId, current);
  participantBySocket.set(socketId, participantId);
}

export function markFinalistGone(socketId: string): void {
  const participantId = participantBySocket.get(socketId);
  participantBySocket.delete(socketId);
  if (!participantId) return;
  const current = sockets.get(participantId);
  if (!current) return;
  current.delete(socketId);
  if (current.size === 0) sockets.delete(participantId);
}

export function connectedFinalistIds(): Set<string> {
  return new Set(sockets.keys());
}

export function resetFinalPresence(): void {
  sockets.clear();
  participantBySocket.clear();
}
