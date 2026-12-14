/**
 * El tiempo que se muestra sale de las marcas del servidor:
 * inicio confirmado y, si existe, el instante en que se aceptó la respuesta 20.
 * El reloj del dispositivo solo interpola entre esas marcas.
 */
export function getElapsedMs(
  session: { startedAt: string; finishedAt: string | null },
  nowMs: number,
): number {
  const start = Date.parse(session.startedAt);
  if (Number.isNaN(start)) return 0;
  const end = session.finishedAt ? Date.parse(session.finishedAt) : nowMs;
  if (Number.isNaN(end)) return 0;
  return Math.max(0, end - start);
}

/** MM:SS. Los minutos pueden pasar de 59. */
export function formatDuration(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
