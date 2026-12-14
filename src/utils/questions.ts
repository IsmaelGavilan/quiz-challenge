import type {
  AnswerOption,
  AssignedQuestion,
  Locale,
  Question,
  QuestionTranslation,
} from '../types/domain';
import { LOCALES, OPTION_IDS } from '../types/domain';
import { canPublish } from './publish';
import { shuffle } from './random';

export function isQuestionComplete(question: Question): boolean {
  return canPublish(question);
}

/** Solo entran en el sorteo las publicadas y completas en los tres idiomas. */
export function isQuestionPlayable(question: Question): boolean {
  return question.status === 'published' && isQuestionComplete(question);
}

export type SelectionResult =
  | { ok: true; questions: Question[] }
  | { ok: false; available: number; required: number };

export function selectQualifyingQuestions(
  questions: readonly Question[],
  count: number,
  random: () => number = Math.random,
): SelectionResult {
  const pool = questions.filter(isQuestionPlayable);
  if (pool.length < count) {
    return { ok: false, available: pool.length, required: count };
  }
  return { ok: true, questions: shuffle(pool, random).slice(0, count) };
}

export function orderedOptions(question: AssignedQuestion, locale: Locale): AnswerOption[] {
  const byId = new Map(question.translations[locale].options.map((option) => [option.id, option]));
  return question.optionOrder.map((id) => {
    const option = byId.get(id);
    if (!option) {
      throw new Error(`Missing option ${id} for question ${question.id}`);
    }
    return option;
  });
}

export function hasAnyPrompt(question: Question): boolean {
  return LOCALES.some((locale) => question.translations[locale]?.prompt.trim());
}

export function createEmptyQuestion(eventId: string, createId: () => string = () => crypto.randomUUID()): Question {
  const translations = Object.fromEntries(
    LOCALES.map((locale) => [
      locale,
      {
        locale,
        prompt: '',
        options: OPTION_IDS.map((id) => ({ id, text: '' })),
      } satisfies QuestionTranslation,
    ]),
  ) as Question['translations'];

  return {
    id: `q-${createId()}`,
    eventId,
    category: 'culture',
    difficulty: 'medium',
    status: 'draft',
    correctOptionId: 'a',
    translations,
  };
}
