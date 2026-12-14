import type { CategoryId, Difficulty, Locale } from '../types/domain';
import type { MessageKey } from './es';

export const LANGUAGE_KEYS: Record<Locale, MessageKey> = {
  es: 'languages.es',
  ca: 'languages.ca',
  en: 'languages.en',
};

export function categoryKey(category: CategoryId): MessageKey {
  return `categories.${category}` as MessageKey;
}

export function difficultyKey(difficulty: Difficulty): MessageKey {
  return `difficulties.${difficulty}` as MessageKey;
}
