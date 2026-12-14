/**
 * Contrato público del ranking.
 * El navegador no envía puntuaciones: estos objetos solo viajan del servidor al cliente.
 *
 * La pantalla en directo ordena a quien ya ha empezado, haya terminado o no:
 * 1. Más aciertos.
 * 2. Menos tiempo. En una partida terminada es el tiempo oficial. En una partida en curso es el tiempo transcurrido.
 * 3. Si el tiempo coincide, finaliza antes quien ya ha terminado.
 * 4. Apodo, para que el orden sea estable. El identificador interno no se envía.
 *
 * Quien está registrado y no ha pulsado Empezar no ocupa puesto.
 * El podio son los puestos 1 a 3. La lista pública llega hasta el puesto 20.
 *
 * `completed` conserva el orden de las partidas terminadas. La final lo usa para elegir finalistas.
 * instanceId cambia en cada arranque del proceso. Una versión menor de otra instancia
 * sustituye a la anterior: es un servidor nuevo reconstruido desde PostgreSQL.
 */

export const RANKING_BOARD_SIZE = 20;

export interface RankingStats {
  registered: number;
  playing: number;
  completed: number;
  progressPercent: number;
  questionCount: number;
}

export interface OfficialRankingRow {
  position: number;
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  incorrectAnswers: number;
  answeredCount: number;
  durationMs: number;
  status: 'completed';
}

export interface LiveRankingRow {
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  incorrectAnswers: number;
  answeredCount: number;
  startedAt: string;
  status: 'playing';
}

export interface StandingRow {
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  incorrectAnswers: number;
  answeredCount: number;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  status: 'playing' | 'completed';
}

export function standingTimeMs(row: StandingRow, nowMs: number): number {
  if (row.status === 'completed' && row.durationMs !== null) return row.durationMs;
  const start = Date.parse(row.startedAt);
  if (Number.isNaN(start)) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, nowMs - start);
}

export function compareStandings(nowMs: number): (left: StandingRow, right: StandingRow) => number {
  return (left, right) => {
    if (right.correctAnswers !== left.correctAnswers) return right.correctAnswers - left.correctAnswers;
    const time = standingTimeMs(left, nowMs) - standingTimeMs(right, nowMs);
    if (time !== 0) return time;
    const leftFinish = left.finishedAt ? Date.parse(left.finishedAt) : Number.POSITIVE_INFINITY;
    const rightFinish = right.finishedAt ? Date.parse(right.finishedAt) : Number.POSITIVE_INFINITY;
    if (leftFinish !== rightFinish) return leftFinish - rightFinish;
    return left.nickname.localeCompare(right.nickname, 'es');
  };
}

export function orderStandings(rows: StandingRow[], nowMs: number): Array<StandingRow & { position: number }> {
  return [...rows].sort(compareStandings(nowMs)).map((row, index) => ({ ...row, position: index + 1 }));
}

export interface RankingSnapshot {
  version: number;
  instanceId: string;
  eventId: string;
  eventStatus: string;
  generatedAt: string;
  stats: RankingStats;
  standings: StandingRow[];
  completed: OfficialRankingRow[];
  live: LiveRankingRow[];
}

export interface RankingWaitingRow {
  nickname: string;
  departmentId: string;
  departmentName: string;
}

export interface AdminRankingSnapshot extends RankingSnapshot {
  waiting: RankingWaitingRow[];
}

export interface RankingUpdatedEvent {
  eventId: string;
  version: number;
  instanceId: string;
}

export interface RankingStatsEvent {
  eventId: string;
  version: number;
  instanceId: string;
  eventStatus: string;
  stats: RankingStats;
}

export interface EventStatusEvent {
  eventId: string;
  version: number;
  instanceId: string;
  status: string;
}

export interface RankingSubscribeAck {
  ok: boolean;
  error?: 'VALIDATION' | 'FORBIDDEN' | 'RATE_LIMITED' | 'UNAVAILABLE';
}

export const RANKING_COALESCE_MS = 200;
