import type { Locale, OptionId, Question, QuestionTranslation } from '../types/domain';
import { LOCALES } from '../types/domain';

export function makeQuestion(id: string, overrides: Partial<Question> = {}): Question {
  const translations = Object.fromEntries(
    LOCALES.map((locale) => [locale, translation(locale, id)]),
  ) as Question['translations'];

  return {
    id,
    eventId: 'event-test',
    category: 'culture',
    difficulty: 'easy',
    status: 'published',
    correctOptionId: 'a',
    translations,
    ...overrides,
  };
}

function translation(locale: Locale, id: string): QuestionTranslation {
  const options: Array<{ id: OptionId; text: string }> = [
    { id: 'a', text: `${id}-a` },
    { id: 'b', text: `${id}-b` },
    { id: 'c', text: `${id}-c` },
  ];
  return { locale, prompt: `Prompt ${id} ${locale}`, options };
}
