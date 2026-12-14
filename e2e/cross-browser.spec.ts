import { expect, test } from '@playwright/test';
import { e2eOrigin } from './env';
import { answerAndAdvance, capturePlay, nickname, readTimer, recoverWithCode, registerAndStart } from './helpers';

test('Firefox recupera la partida empezada en Chromium', async ({ playwright }) => {
  const label = nickname('xf');
  const chromium = await playwright.chromium.launch();
  const firefox = await playwright.firefox.launch();
  try {
    const origin = await chromium.newContext({ baseURL: e2eOrigin });
    await origin.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: e2eOrigin });
    const page = await origin.newPage();
    const { code, nickname: name } = await registerAndStart(page, label);
    await answerAndAdvance(page, 2);
    await expect.poll(() => readTimer(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    const before = await capturePlay(page);
    await origin.close();
    await chromium.close();

    const clean = await firefox.newContext({ baseURL: e2eOrigin });
    const recovered = await clean.newPage();
    await recoverWithCode(recovered, code);
    await expect(recovered).toHaveURL(/\/play$/);
    const after = await capturePlay(recovered);
    expect(after.me.participant.nickname).toBe(name);
    expect(after.me.participant.departmentId).toBe('investigacion');
    expect(after.me.session.startedAt).toBe(before.me.session.startedAt);
    expect(after.me.session.answeredCount).toBe(2);
    expect(after.prompt).toBe(before.prompt);
    expect(after.options).toEqual(before.options);
    expect(after.score).toBe(before.score);
    expect(after.timer).toBeGreaterThanOrEqual(before.timer);
    await clean.close();
  } finally {
    await chromium.close().catch(() => undefined);
    await firefox.close().catch(() => undefined);
  }
});
