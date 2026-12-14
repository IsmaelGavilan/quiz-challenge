import { describe, expect, it } from 'vitest';
import { summarizeScore } from '../utils/scoring';
import { makeQuestion } from '../test/fixtures';

describe('puntuación', () => {
  it('calcula aciertos, errores y porcentaje sobre las 20 preguntas', () => {
    const questions = Array.from({ length: 20 }, (_, index) => makeQuestion(`q-${index}`));
    const answers = questions.map((question, index) => ({
      correct: index < 12,
      questionId: question.id,
    }));
    expect(summarizeScore({ questions, answers })).toEqual({
      correctCount: 12,
      incorrectCount: 8,
      totalQuestions: 20,
      accuracyPercent: 60,
    });
  });
});
