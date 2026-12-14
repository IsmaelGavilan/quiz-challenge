export const LOCALES = ['es', 'ca', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const OPTION_IDS = ['a', 'b', 'c'] as const;
export type OptionId = (typeof OPTION_IDS)[number];

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const QUESTION_STATUSES = ['draft', 'published'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

export const CATEGORY_IDS = [
  'geography',
  'science',
  'history',
  'art',
  'literature',
  'sports',
  'nature',
  'technology',
  'culture',
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export type CompetitionStage = 'qualifying' | 'final';
export type EventStatus = 'draft' | 'qualifying' | 'final' | 'finished';
export type SessionStatus = 'in_progress' | 'feedback' | 'completed';
export type ParticipantStatus = 'playing' | 'completed';

export const SESSION_SCHEMA_VERSION = 1;

export interface Event {
  id: string;
  name: string;
  status: EventStatus;
  qualifyingQuestionCount: number;
  /** Tamaño previsto del banco clasificatorio en la versión definitiva. */
  qualifyingBankSize: number;
  finalQuestionCount: number;
  finalistCount: number;
}

export interface Department {
  id: string;
  labelKey: string;
}

export interface Participant {
  id: string;
  eventId: string;
  nickname: string;
  departmentId: string;
  createdAt: string;
}

export interface AnswerOption {
  id: OptionId;
  text: string;
}

export interface QuestionTranslation {
  locale: Locale;
  prompt: string;
  options: AnswerOption[];
}

/**
 * El identificador de la respuesta correcta es estable:
 * no depende del idioma ni del orden en el que se muestren las opciones.
 */
export interface Question {
  id: string;
  eventId: string;
  category: CategoryId;
  difficulty: Difficulty;
  status: QuestionStatus;
  correctOptionId: OptionId;
  translations: Record<Locale, QuestionTranslation>;
}

export interface AssignedQuestion {
  id: string;
  category: CategoryId;
  difficulty: Difficulty;
  correctOptionId: OptionId;
  translations: Record<Locale, QuestionTranslation>;
  optionOrder: OptionId[];
}

export interface PlayerAnswer {
  questionId: string;
  selectedOptionId: OptionId;
  correct: boolean;
  answeredAt: string;
}

export interface GameSession {
  schemaVersion: typeof SESSION_SCHEMA_VERSION;
  id: string;
  eventId: string;
  participant: Participant;
  locale: Locale;
  startedAt: string;
  finishedAt: string | null;
  questions: AssignedQuestion[];
  answers: PlayerAnswer[];
  currentQuestionIndex: number;
  status: SessionStatus;
}

export interface GameResult {
  sessionId: string;
  eventId: string;
  participantId: string;
  nickname: string;
  departmentId: string;
  correctCount: number;
  incorrectCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  elapsedMs: number;
  finishedAt: string;
  stage: CompetitionStage;
}

export interface RankingEntry {
  position: number;
  participantId: string;
  nickname: string;
  departmentId: string;
  departmentLabel?: string;
  correctCount: number;
  elapsedMs: number;
  answeredCount: number;
  status: ParticipantStatus;
  /** Fila de ejemplo. El ranking oficial llegará con el servidor. */
  isDemo: boolean;
}

export interface ScoreSummary {
  correctCount: number;
  incorrectCount: number;
  totalQuestions: number;
  accuracyPercent: number;
}

export interface RankableParticipant {
  participantId: string;
  nickname: string;
  departmentId: string;
  correctCount: number;
  elapsedMs: number;
  answeredCount: number;
  status: ParticipantStatus;
  isDemo: boolean;
}
