import { describe, expect, it } from 'vitest';
import { formatDuration, getElapsedMs } from '../utils/timer';

describe('cronómetro', () => {
  it('formatea minutos por encima de 59', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(90_000)).toBe('01:30');
    expect(formatDuration(59 * 60 * 1000 + 59_000)).toBe('59:59');
    expect(formatDuration(60 * 60 * 1000)).toBe('60:00');
    expect(formatDuration(75 * 60 * 1000)).toBe('75:00');
  });

  it('continúa desde la hora de inicio original al cerrar y reabrir', () => {
    const session = { startedAt: '2026-06-01T10:00:00.000Z', finishedAt: null };
    const closedAt = Date.parse('2026-06-01T10:04:10.000Z');
    expect(getElapsedMs(session, closedAt)).toBe(250_000);
    const reopenedAt = closedAt + 5_000;
    expect(getElapsedMs(session, reopenedAt)).toBe(255_000);
  });

  it('no sigue sumando cuando ya hay hora de finalización', () => {
    const session = {
      startedAt: '2026-06-01T10:00:00.000Z',
      finishedAt: '2026-06-01T10:03:00.000Z',
    };
    expect(getElapsedMs(session, Date.parse('2026-06-01T10:20:00.000Z'))).toBe(180_000);
  });
});
