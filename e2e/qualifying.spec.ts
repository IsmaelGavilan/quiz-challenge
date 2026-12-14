import { expect, test } from '@playwright/test';
import { e2eOrigin } from './env';
import { answerAndAdvance, capturePlay, nickname, readTimer, recoverWithCode, registerAndStart } from './helpers';

test('recupera la partida en una sesión limpia y congela el tiempo al terminar', async ({ browser }) => {
  const label = nickname('qa');
  const first = await browser.newContext({ baseURL: e2eOrigin });
  await first.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: e2eOrigin });
  const page = await first.newPage();
  const { code, nickname: name } = await registerAndStart(page, label);
  await answerAndAdvance(page, 3);
  await expect.poll(() => readTimer(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  const before = await capturePlay(page);
  expect(before.me.participant.nickname).toBe(name);
  expect(before.me.participant.departmentId).toBe('investigacion');
  expect(before.me.participant.language).toBe('es');
  expect(before.me.session.answeredCount).toBe(3);
  expect(before.me.session.currentQuestionIndex).toBe(3);
  expect(before.progress).toContain('Pregunta 4 de 15');
  await first.close();

  const clean = await browser.newContext({ baseURL: e2eOrigin });
  const recovered = await clean.newPage();
  await recoverWithCode(recovered, code);
  await expect(recovered).toHaveURL(/\/play$/);
  const after = await capturePlay(recovered);
  expect(after.me.participant.nickname).toBe(name);
  expect(after.me.participant.departmentId).toBe('investigacion');
  expect(after.me.participant.language).toBe('es');
  expect(after.me.session.startedAt).toBe(before.me.session.startedAt);
  expect(after.me.session.answeredCount).toBe(before.me.session.answeredCount);
  expect(after.me.session.currentQuestionIndex).toBe(before.me.session.currentQuestionIndex);
  expect(after.prompt).toBe(before.prompt);
  expect(after.options).toEqual(before.options);
  expect(after.me.question?.id).toBe(before.me.question?.id);
  expect(after.score).toBe(before.score);
  expect(after.timer).toBeGreaterThanOrEqual(before.timer);

  await answerAndAdvance(recovered, 11);
  await recovered.getByRole('group', { name: 'Respuestas' }).getByRole('button').first().click();
  await expect(recovered.locator('p').filter({ hasText: /^Tiempo final$/ })).toBeVisible();
  const frozen = await readTimer(recovered);
  await recovered.waitForTimeout(2200);
  expect(await readTimer(recovered)).toBe(frozen);
  await recovered.getByRole('button', { name: 'Ver resultados' }).click();
  await expect(recovered).toHaveURL(/\/results$/);
  await expect(recovered.getByText('Clasificatoria completada')).toBeVisible();
  await expect(recovered.getByRole('heading', { level: 1 })).toContainText(name);
  await expect(recovered.getByText('Investigación', { exact: true })).toBeVisible();
  const finished = await recovered.evaluate(async () => {
    const response = await fetch('/api/v1/game/result', {
      credentials: 'include',
      headers: { 'X-Quiz-Client': 'web' },
    });
    return response.json() as {
      session: { status: string; answeredCount: number; finishedAt: string | null };
      result: { totalQuestions: number; correctAnswers: number; incorrectAnswers: number; durationMs: number };
    };
  });
  expect(finished.session.status).toBe('COMPLETED');
  expect(finished.session.answeredCount).toBe(15);
  expect(finished.session.finishedAt).toBeTruthy();
  expect(finished.result.totalQuestions).toBe(15);
  expect(finished.result.correctAnswers + finished.result.incorrectAnswers).toBe(15);
  await clean.close();

  const again = await browser.newContext({ baseURL: e2eOrigin });
  const results = await again.newPage();
  await recoverWithCode(results, code);
  await expect(results).toHaveURL(/\/results$/);
  await expect(results.getByText('Clasificatoria completada')).toBeVisible();
  await expect(results.getByRole('heading', { level: 1 })).toContainText(name);
  await expect(results.getByText('Investigación', { exact: true })).toBeVisible();
  await expect(results.getByRole('button', { name: 'Empezar' })).toHaveCount(0);
  await again.close();
});
