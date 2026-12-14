/**
 * Contrato público de la gran final.
 * La clasificatoria no suma puntos aquí.
 * Una respuesta solo vale si el servidor la registra en o antes de closesAt.
 * El reloj del dispositivo no abre ni cierra preguntas.
 */

export const FINAL_QUESTION_COUNT = 10;
export const FINALIST_COUNT = 20;
export const FINAL_QUESTION_TIME_MS = 30_000;
export const FINAL_COUNTDOWN_MS = 4000;
export const FINAL_QUESTION_TIME_MIN_MS = 10_000;
export const FINAL_QUESTION_TIME_MAX_MS = 60_000;
export const FINAL_QUESTION_TIME_TEST_MIN_MS = 1_000;

export const FINAL_STATUSES = [
  'NOT_READY',
  'READY',
  'WAITING',
  'COUNTDOWN',
  'QUESTION_ACTIVE',
  'QUESTION_CLOSED',
  'BETWEEN_QUESTIONS',
  'COMPLETED',
] as const;

export type FinalStatus = (typeof FINAL_STATUSES)[number];
export type FinalOptionId = 'a' | 'b' | 'c';
export type FinalLanguage = 'es' | 'ca' | 'en';

export interface FinalOptionView {
  id: FinalOptionId;
  text: string;
}

export interface FinalTranslationView {
  text: string;
  options: FinalOptionView[];
}

export interface FinalQuestionView {
  id: string;
  position: number;
  total: number;
  openedAt: string | null;
  closesAt: string | null;
  closedAt: string | null;
  answersReceived: number;
  answersExpected: number;
  translations: Record<FinalLanguage, FinalTranslationView>;
  correctOptionId: FinalOptionId | null;
  optionCounts: { a: number; b: number; c: number; unanswered: number } | null;
}

export interface FinalistView {
  nickname: string;
  departmentId: string;
  departmentName: string;
}

export interface FinalRankingRow {
  position: number;
  nickname: string;
  departmentId: string;
  departmentName: string;
  answeredCount: number;
  correctAnswers: number;
  totalResponseTimeMs: number;
  tiedForFirst: boolean;
}

export type FinalOutcome =
  | {
      kind: 'winner';
      nickname: string;
      departmentName: string;
      correctAnswers: number;
      totalResponseTimeMs: number;
    }
  | { kind: 'tie'; nicknames: string[] };

export interface FinalSnapshot {
  eventId: string;
  eventName: string;
  status: FinalStatus;
  questionTimeMs: number;
  serverNow: string;
  version: number;
  instanceId: string;
  countdownStartsAt: string | null;
  countdownEndsAt: string | null;
  finalists: FinalistView[];
  question: FinalQuestionView | null;
  ranking: FinalRankingRow[] | null;
  outcome: FinalOutcome | null;
}

export interface FinalPlayerView {
  eligible: boolean;
  reason: 'QUALIFYING_INCOMPLETE' | 'NOT_SELECTED' | 'NOT_CONFIRMED' | null;
  registeredAnswer: boolean;
  yourOptionId: FinalOptionId | null;
  yourCorrect: boolean | null;
  scoreCorrect: number;
  scoreTimeMs: number;
  snapshot: FinalSnapshot | null;
}

export interface FinalCandidate {
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  durationMs: number;
  proposed: boolean;
}

export interface FinalProposal {
  slots: number;
  eligible: number;
  shortfall: boolean;
  confirmed: boolean;
  candidates: FinalCandidate[];
}

export interface FinalAdminView {
  snapshot: FinalSnapshot;
  connectedNicknames: string[];
  disconnectedNicknames: string[];
  pendingAnswers: number;
  controls: {
    prepare: boolean;
    start: boolean;
    showResults: boolean;
    next: boolean;
    finish: boolean;
  };
}

export function countdownMark(startsAtMs: number, nowMs: number): '3' | '2' | '1' | 'GO' | null {
  const elapsed = nowMs - startsAtMs;
  if (elapsed < 0 || elapsed >= FINAL_COUNTDOWN_MS) return null;
  if (elapsed < 1000) return '3';
  if (elapsed < 2000) return '2';
  if (elapsed < 3000) return '1';
  return 'GO';
}
