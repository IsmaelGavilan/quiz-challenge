import { describe, expect, it } from 'vitest';
import { DEMO_QUESTIONS } from '../data/demoQuestions';
import { LOCALES } from '../types/domain';
import { orderedOptions, selectQualifyingQuestions } from '../utils/questions';
import { mulberry32 } from '../utils/random';
import { createGameSession } from '../utils/session';
import { makeQuestion } from '../test/fixtures';

describe('selección de preguntas', () => {
  it('selecciona 20 preguntas distintas', () => {
    const catalog = Array.from({ length: 30 }, (_, index) => makeQuestion(`q-${index}`));
    const selected = selectQualifyingQuestions(catalog, 20, mulberry32(7));
    expect(selected.ok).toBe(true);
    if (!selected.ok) return;
    expect(selected.questions).toHaveLength(20);
    expect(new Set(selected.questions.map((question) => question.id)).size).toBe(20);
  });

  it('sigue sin repetir aunque el azar devuelva siempre cero', () => {
    const catalog = Array.from({ length: 25 }, (_, index) => makeQuestion(`q-${index}`));
    const selected = selectQualifyingQuestions(catalog, 20, () => 0);
    expect(selected.ok).toBe(true);
    if (!selected.ok) return;
    expect(new Set(selected.questions.map((question) => question.id)).size).toBe(20);
  });

  it('solo usa preguntas publicadas y completas en los tres idiomas', () => {
    const playable = Array.from({ length: 22 }, (_, index) => makeQuestion(`ready-${index}`));
    const drafts = Array.from({ length: 3 }, (_, index) => makeQuestion(`draft-${index}`, { status: 'draft' }));
    const incomplete = makeQuestion('broken', {
      translations: {
        ...makeQuestion('broken').translations,
        ca: { ...makeQuestion('broken').translations.ca, prompt: '   ' },
      },
    });
    const selected = selectQualifyingQuestions([...playable, ...drafts, incomplete], 20, mulberry32(3));
    expect(selected.ok).toBe(true);
    if (!selected.ok) return;
    const ids = selected.questions.map((question) => question.id);
    expect(ids.every((id) => id.startsWith('ready-'))).toBe(true);
    expect(ids).not.toContain('broken');
    expect(ids.some((id) => id.startsWith('draft-'))).toBe(false);

    const tooMany = selectQualifyingQuestions([...playable, ...drafts, incomplete], 23, mulberry32(3));
    expect(tooMany).toEqual({ ok: false, available: 22, required: 23 });
  });

  it('conserva la respuesta correcta al reordenar las opciones', () => {
    const question = makeQuestion('q-1', { correctOptionId: 'b' });
    const session = createGameSession({
      eventId: 'event-test',
      participant: {
        id: 'p1',
        eventId: 'event-test',
        nickname: 'Ana',
        departmentId: 'it',
        createdAt: '2026-06-01T10:00:00.000Z',
      },
      locale: 'es',
      questions: [question],
      nowIso: '2026-06-01T10:00:00.000Z',
      random: mulberry32(4),
      createId: () => 'session-1',
    });
    const assigned = session.questions[0];
    expect(assigned?.correctOptionId).toBe('b');
    expect(assigned?.optionOrder).toHaveLength(3);
    expect(new Set(assigned?.optionOrder).size).toBe(3);

    for (const locale of LOCALES) {
      const ordered = orderedOptions(assigned!, locale);
      expect(ordered.find((option) => option.id === 'b')?.text).toBe('q-1-b');
    }
  });

  it('el banco de demostración permite una partida de 20', () => {
    expect(DEMO_QUESTIONS).toHaveLength(25);
    const selected = selectQualifyingQuestions(DEMO_QUESTIONS, 20, mulberry32(11));
    expect(selected.ok).toBe(true);
    if (!selected.ok) return;
    const ids = new Set(DEMO_QUESTIONS.map((question) => question.id));
    expect(new Set(selected.questions.map((question) => question.id)).size).toBe(20);
    expect(selected.questions.every((question) => ids.has(question.id))).toBe(true);
    for (const question of selected.questions) {
      for (const locale of LOCALES) {
        expect(question.translations[locale].options).toHaveLength(3);
      }
    }
  });
});
