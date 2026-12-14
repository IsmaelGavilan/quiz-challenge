import { describe, expect, it } from 'vitest';
import { canPublish, getPublishIssues } from '../utils/publish';
import { isQuestionPlayable } from '../utils/questions';
import { makeQuestion } from '../test/fixtures';

describe('publicación de preguntas', () => {
  it('exige traducciones, tres opciones y una respuesta correcta', () => {
    const complete = makeQuestion('ready');
    expect(canPublish(complete)).toBe(true);
    expect(getPublishIssues(complete)).toEqual([]);

    const missingPrompt = makeQuestion('missing-prompt', {
      translations: {
        ...makeQuestion('missing-prompt').translations,
        ca: { ...makeQuestion('missing-prompt').translations.ca, prompt: ' ' },
      },
    });
    expect(canPublish(missingPrompt)).toBe(false);
    expect(getPublishIssues(missingPrompt).some((issue) => issue.code === 'prompt' && issue.locale === 'ca')).toBe(
      true,
    );

    const missingOption = makeQuestion('missing-option');
    missingOption.translations.en.options[2] = { id: 'c', text: '   ' };
    expect(canPublish(missingOption)).toBe(false);
    expect(
      getPublishIssues(missingOption).some(
        (issue) => issue.code === 'option-text' && issue.locale === 'en' && issue.optionId === 'c',
      ),
    ).toBe(true);

    const draft = makeQuestion('draft', { status: 'draft' });
    expect(canPublish(draft)).toBe(true);
    expect(isQuestionPlayable(draft)).toBe(false);
    expect(isQuestionPlayable(missingPrompt)).toBe(false);
  });
});
