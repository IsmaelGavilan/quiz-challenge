import type {
  AssignedQuestion,
  Event,
  GameSession,
  Locale,
  OptionId,
  Participant,
  PlayerAnswer,
  Question,
  QuestionTranslation,
} from '../types/domain';
import { LOCALES, OPTION_IDS, SESSION_SCHEMA_VERSION } from '../types/domain';
import { isLocale, isOptionId, isSessionStatus } from './guards';
import { normalizeNickname, validateNickname, type NicknameError } from './nickname';
import { selectQualifyingQuestions } from './questions';
import { shuffle } from './random';

export type StartError =
  | { field: 'nickname'; code: NicknameError }
  | { field: 'department' }
  | { field: 'questions'; available: number; required: number };

export type StartResult = { ok: true; session: GameSession } | { ok: false; error: StartError };

export type RecordAnswerResult =
  | { ok: true; session: GameSession }
  | { ok: false; reason: 'completed' | 'duplicate' | 'not-answering' | 'invalid-option' | 'missing-question' };

function snapshotQuestion(question: Question, random: () => number): AssignedQuestion {
  const translations = structuredClone(question.translations) as Record<Locale, QuestionTranslation>;
  return {
    id: question.id,
    category: question.category,
    difficulty: question.difficulty,
    correctOptionId: question.correctOptionId,
    translations,
    optionOrder: shuffle(OPTION_IDS, random),
  };
}

export function createGameSession(input: {
  eventId: string;
  participant: Participant;
  locale: Locale;
  questions: readonly Question[];
  nowIso: string;
  random?: () => number;
  createId?: () => string;
}): GameSession {
  const random = input.random ?? Math.random;
  const createId = input.createId ?? (() => crypto.randomUUID());
  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    id: createId(),
    eventId: input.eventId,
    participant: input.participant,
    locale: input.locale,
    startedAt: input.nowIso,
    finishedAt: null,
    questions: input.questions.map((question) => snapshotQuestion(question, random)),
    answers: [],
    currentQuestionIndex: 0,
    status: 'in_progress',
  };
}

export function startQualifying(input: {
  event: Event;
  catalog: readonly Question[];
  nickname: string;
  departmentId: string;
  locale: Locale;
  takenNicknames: readonly string[];
  departmentIds: readonly string[];
  now: Date;
  random?: () => number;
  createId?: () => string;
}): StartResult {
  const nicknameError = validateNickname(input.nickname, input.takenNicknames);
  if (nicknameError) return { ok: false, error: { field: 'nickname', code: nicknameError } };
  if (!input.departmentIds.includes(input.departmentId)) {
    return { ok: false, error: { field: 'department' } };
  }

  const selected = selectQualifyingQuestions(
    input.catalog,
    input.event.qualifyingQuestionCount,
    input.random,
  );
  if (!selected.ok) {
    return {
      ok: false,
      error: { field: 'questions', available: selected.available, required: selected.required },
    };
  }

  const createId = input.createId ?? (() => crypto.randomUUID());
  const nowIso = input.now.toISOString();
  const participant: Participant = {
    id: createId(),
    eventId: input.event.id,
    nickname: normalizeNickname(input.nickname),
    departmentId: input.departmentId,
    createdAt: nowIso,
  };

  return {
    ok: true,
    session: createGameSession({
      eventId: input.event.id,
      participant,
      locale: input.locale,
      questions: selected.questions,
      nowIso,
      random: input.random,
      createId,
    }),
  };
}

export function recordAnswer(
  session: GameSession,
  selectedOptionId: OptionId,
  nowIso: string,
): RecordAnswerResult {
  if (session.status === 'completed') return { ok: false, reason: 'completed' };
  if (session.status !== 'in_progress') return { ok: false, reason: 'not-answering' };

  const question = session.questions[session.currentQuestionIndex];
  if (!question) return { ok: false, reason: 'missing-question' };
  if (session.answers.some((answer) => answer.questionId === question.id)) {
    return { ok: false, reason: 'duplicate' };
  }
  if (!question.optionOrder.includes(selectedOptionId)) {
    return { ok: false, reason: 'invalid-option' };
  }

  const isLast = session.currentQuestionIndex === session.questions.length - 1;
  const answer: PlayerAnswer = {
    questionId: question.id,
    selectedOptionId,
    correct: selectedOptionId === question.correctOptionId,
    answeredAt: nowIso,
  };

  return {
    ok: true,
    session: {
      ...session,
      answers: [...session.answers, answer],
      status: 'feedback',
      finishedAt: isLast ? nowIso : null,
    },
  };
}

export function continueAfterFeedback(session: GameSession): GameSession {
  if (session.status !== 'feedback') return session;
  const lastIndex = session.questions.length - 1;
  if (session.currentQuestionIndex >= lastIndex) {
    return { ...session, status: 'completed' };
  }
  return {
    ...session,
    status: 'in_progress',
    currentQuestionIndex: session.currentQuestionIndex + 1,
  };
}

function isTranslation(value: unknown, locale: Locale): value is QuestionTranslation {
  if (!value || typeof value !== 'object') return false;
  const translation = value as QuestionTranslation;
  if (translation.locale !== locale || typeof translation.prompt !== 'string') return false;
  if (!Array.isArray(translation.options) || translation.options.length !== OPTION_IDS.length) return false;
  return translation.options.every(
    (option, index) => option?.id === OPTION_IDS[index] && typeof option.text === 'string',
  );
}

function isAssignedQuestion(value: unknown): value is AssignedQuestion {
  if (!value || typeof value !== 'object') return false;
  const question = value as AssignedQuestion;
  if (typeof question.id !== 'string' || question.id.length === 0) return false;
  if (!isOptionId(question.correctOptionId)) return false;
  if (!Array.isArray(question.optionOrder) || question.optionOrder.length !== OPTION_IDS.length) return false;
  if (!question.optionOrder.every((id) => isOptionId(id))) return false;
  if ([...question.optionOrder].sort().join('') !== 'abc') return false;
  if (!question.translations) return false;
  return LOCALES.every((locale) => isTranslation(question.translations[locale], locale));
}

function isPlayerAnswer(value: unknown): value is PlayerAnswer {
  if (!value || typeof value !== 'object') return false;
  const answer = value as PlayerAnswer;
  return (
    typeof answer.questionId === 'string' &&
    isOptionId(answer.selectedOptionId) &&
    typeof answer.correct === 'boolean' &&
    typeof answer.answeredAt === 'string'
  );
}

/** Recupera una sesión guardada. Si el JSON no cumple las invariantes, se descarta. */
export function parseSession(value: unknown): GameSession | null {
  if (!value || typeof value !== 'object') return null;
  const session = value as Partial<GameSession>;
  if (session.schemaVersion !== SESSION_SCHEMA_VERSION) return null;
  if (typeof session.id !== 'string' || typeof session.eventId !== 'string') return null;
  if (!session.participant || typeof session.participant.id !== 'string') return null;
  if (typeof session.participant.nickname !== 'string') return null;
  if (typeof session.participant.departmentId !== 'string') return null;
  if (typeof session.participant.createdAt !== 'string') return null;
  if (!isLocale(session.locale)) return null;
  if (typeof session.startedAt !== 'string') return null;
  if (session.finishedAt !== null && typeof session.finishedAt !== 'string') return null;
  if (!Array.isArray(session.questions) || session.questions.length === 0) return null;
  if (!session.questions.every((question) => isAssignedQuestion(question))) return null;
  if (!Array.isArray(session.answers) || !session.answers.every((answer) => isPlayerAnswer(answer))) return null;
  if (typeof session.currentQuestionIndex !== 'number') return null;
  if (!isSessionStatus(session.status)) return null;
  if (session.currentQuestionIndex < 0 || session.currentQuestionIndex >= session.questions.length) return null;

  const answered = session.answers.length;
  if (session.status === 'in_progress' && answered !== session.currentQuestionIndex) return null;
  if (session.status === 'feedback' && answered !== session.currentQuestionIndex + 1) return null;
  if (session.status === 'completed') {
    if (!session.finishedAt || answered !== session.questions.length) return null;
  }
  if (session.status === 'in_progress' && session.finishedAt) return null;

  const questionIds = new Set(session.questions.map((question) => question.id));
  if (questionIds.size !== session.questions.length) return null;
  if (session.answers.some((answer) => !questionIds.has(answer.questionId))) return null;

  return session as GameSession;
}
