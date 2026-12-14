import { describe, expect, it } from 'vitest';
import { CURRENT_EVENT } from '../data/event';
import { createMemoryStore } from '../services/storage';
import { createSessionRepository } from '../services/sessionRepository';
import type { GameSession, Participant } from '../types/domain';
import { getElapsedMs } from '../utils/timer';
import { mulberry32 } from '../utils/random';
import { createGameSession, recordAnswer, continueAfterFeedback, startQualifying } from '../utils/session';
import { makeQuestion } from '../test/fixtures';

const participant: Participant = {
  id: 'player-1',
  eventId: 'event-test',
  nickname: 'Ana',
  departmentId: 'it',
  createdAt: '2026-06-01T10:00:00.000Z',
};

describe('sesión de juego', () => {
  it('bloquea una segunda respuesta a la misma pregunta', () => {
    const session = createGameSession({
      eventId: 'event-test',
      participant,
      locale: 'es',
      questions: [makeQuestion('only')],
      nowIso: '2026-06-01T10:00:00.000Z',
      random: () => 0,
      createId: () => 'session-1',
    });
    const first = recordAnswer(session, 'a', '2026-06-01T10:00:05.000Z');
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const again = recordAnswer(first.session, 'b', '2026-06-01T10:00:06.000Z');
    expect(again).toEqual({ ok: false, reason: 'not-answering' });

    const tampered: GameSession = { ...first.session, status: 'in_progress' };
    const duplicate = recordAnswer(tampered, 'b', '2026-06-01T10:00:07.000Z');
    expect(duplicate).toEqual({ ok: false, reason: 'duplicate' });
    expect(tampered.answers).toHaveLength(1);
  });

  it('recupera el progreso, el orden y la hora de inicio', () => {
    let sequence = 0;
    const started = startQualifying({
      event: CURRENT_EVENT,
      catalog: Array.from({ length: 25 }, (_, index) => makeQuestion(`bank-${index}`)),
      nickname: '  Ana  ',
      departmentId: 'it',
      locale: 'ca',
      takenNicknames: ['Laia'],
      departmentIds: ['it', 'sales'],
      now: new Date('2026-06-01T10:00:00.000Z'),
      random: mulberry32(9),
      createId: () => `id-${sequence++}`,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.session.questions).toHaveLength(20);
    expect(started.session.participant.nickname).toBe('Ana');
    expect(started.session.startedAt).toBe('2026-06-01T10:00:00.000Z');

    const optionId = started.session.questions[0]?.optionOrder[0];
    expect(optionId).toBeTruthy();
    const answered = recordAnswer(started.session, optionId!, '2026-06-01T10:00:12.000Z');
    expect(answered.ok).toBe(true);
    if (!answered.ok) return;
    const advanced = continueAfterFeedback(answered.session);

    const repository = createSessionRepository(createMemoryStore());
    repository.save(advanced);
    const loaded = repository.load();
    expect(loaded).not.toBeNull();
    if (!loaded) return;
    expect(loaded.startedAt).toBe(advanced.startedAt);
    expect(loaded.locale).toBe('ca');
    expect(loaded.currentQuestionIndex).toBe(1);
    expect(loaded.answers.map((answer) => answer.questionId)).toEqual([advanced.questions[0]?.id]);
    expect(loaded.questions.map((question) => question.id)).toEqual(advanced.questions.map((question) => question.id));
    expect(loaded.questions.map((question) => question.optionOrder)).toEqual(
      advanced.questions.map((question) => question.optionOrder),
    );
    expect(loaded.answers.some((answer) => answer.questionId === loaded.questions[1]?.id)).toBe(false);

    const reopenedAt = Date.parse('2026-06-01T10:02:00.000Z');
    expect(getElapsedMs(loaded, reopenedAt)).toBe(120_000);
  });

  it('detiene el cronómetro exactamente al responder la pregunta 20', () => {
    let session = createGameSession({
      eventId: 'event-test',
      participant,
      locale: 'en',
      questions: Array.from({ length: 20 }, (_, index) => makeQuestion(`q-${index}`)),
      nowIso: '2026-06-01T10:00:00.000Z',
      random: () => 0,
      createId: () => 'session-20',
    });

    for (let index = 0; index < 19; index += 1) {
      const answered = recordAnswer(session, 'a', `2026-06-01T10:00:${String(index).padStart(2, '0')}.000Z`);
      expect(answered.ok).toBe(true);
      if (!answered.ok) return;
      expect(answered.session.finishedAt).toBeNull();
      session = continueAfterFeedback(answered.session);
    }

    expect(session.currentQuestionIndex).toBe(19);
    const finishedAt = '2026-06-01T10:03:00.000Z';
    const last = recordAnswer(session, 'a', finishedAt);
    expect(last.ok).toBe(true);
    if (!last.ok) return;
    expect(last.session.finishedAt).toBe(finishedAt);
    expect(last.session.status).toBe('feedback');
    expect(last.session.answers).toHaveLength(20);
    expect(getElapsedMs(last.session, Date.parse('2026-06-01T11:00:00.000Z'))).toBe(180_000);

    const after = continueAfterFeedback(last.session);
    expect(after.status).toBe('completed');
    expect(after.finishedAt).toBe(finishedAt);
  });
});
