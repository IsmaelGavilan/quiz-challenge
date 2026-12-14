const LANGUAGES = ['es', 'ca', 'en'] as const;

export interface TranslationRow {
  language: string;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
}

export function isPlayableQuestion(question: {
  correctOptionId: string;
  translations: TranslationRow[];
}): boolean {
  if (question.correctOptionId !== 'a' && question.correctOptionId !== 'b' && question.correctOptionId !== 'c') {
    return false;
  }
  const byLanguage = new Map(question.translations.map((item) => [item.language, item]));
  return LANGUAGES.every((language) => {
    const translation = byLanguage.get(language);
    if (!translation) return false;
    return [translation.text, translation.optionA, translation.optionB, translation.optionC].every(
      (value) => value.trim().length > 0,
    );
  });
}
