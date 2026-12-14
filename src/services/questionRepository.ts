import type { Question } from '../types/domain';
import { LOCALES, OPTION_IDS } from '../types/domain';
import { isOptionId } from '../utils/guards';
import { STORAGE_KEYS, readJson, type KeyValueStore } from './storage';

export interface QuestionRepository {
  list(): Question[];
  saveAll(questions: Question[]): void;
  resetToSeed(): void;
}

function isStoredQuestion(value: unknown): value is Question {
  if (!value || typeof value !== 'object') return false;
  const question = value as Question;
  if (typeof question.id !== 'string' || typeof question.eventId !== 'string') return false;
  if (question.status !== 'draft' && question.status !== 'published') return false;
  if (!isOptionId(question.correctOptionId)) return false;
  if (!question.translations) return false;
  return LOCALES.every((locale) => {
    const translation = question.translations[locale];
    if (!translation || !Array.isArray(translation.options)) return false;
    if (translation.options.length !== OPTION_IDS.length) return false;
    return translation.options.every(
      (option, index) => option?.id === OPTION_IDS[index] && typeof option.text === 'string',
    );
  });
}

export function parseQuestionList(value: unknown): Question[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((item) => isStoredQuestion(item))) return null;
  return value;
}

/**
 * Hoy lee una semilla local y, si el administrador ha editado el banco, localStorage.
 * Mañana esta misma interfaz puede implementarse con la API REST.
 */
export function createQuestionRepository(
  store: KeyValueStore,
  seed: readonly Question[],
): QuestionRepository {
  return {
    list() {
      const stored = parseQuestionList(readJson(store, STORAGE_KEYS.questions));
      return stored ?? seed.map((question) => structuredClone(question));
    },
    saveAll(questions) {
      store.setItem(STORAGE_KEYS.questions, JSON.stringify(questions));
    },
    resetToSeed() {
      store.removeItem(STORAGE_KEYS.questions);
    },
  };
}
