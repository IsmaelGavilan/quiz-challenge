import type { Locale, OptionId, Question } from '../types/domain';
import { CATEGORY_IDS, DIFFICULTIES, LOCALES, OPTION_IDS } from '../types/domain';

export interface PublishIssue {
  code: 'category' | 'difficulty' | 'correct' | 'prompt' | 'options' | 'option-text' | 'option-ids';
  locale?: Locale;
  optionId?: OptionId;
}

export function getPublishIssues(question: Question): PublishIssue[] {
  const issues: PublishIssue[] = [];

  if (!(CATEGORY_IDS as readonly string[]).includes(question.category)) {
    issues.push({ code: 'category' });
  }
  if (!(DIFFICULTIES as readonly string[]).includes(question.difficulty)) {
    issues.push({ code: 'difficulty' });
  }
  if (!OPTION_IDS.includes(question.correctOptionId)) {
    issues.push({ code: 'correct' });
  }

  for (const locale of LOCALES) {
    const translation = question.translations?.[locale];
    if (!translation?.prompt?.trim()) {
      issues.push({ code: 'prompt', locale });
    }
    if (!translation || translation.options?.length !== OPTION_IDS.length) {
      issues.push({ code: 'options', locale });
      continue;
    }

    const idsMatch = OPTION_IDS.every((id, index) => translation.options[index]?.id === id);
    if (!idsMatch) {
      issues.push({ code: 'option-ids', locale });
    }

    for (const option of translation.options) {
      if (!option.text.trim()) {
        issues.push({ code: 'option-text', locale, optionId: option.id });
      }
    }

    if (!translation.options.some((option) => option.id === question.correctOptionId)) {
      issues.push({ code: 'correct', locale });
    }
  }

  return issues;
}

export function canPublish(question: Question): boolean {
  return getPublishIssues(question).length === 0;
}
