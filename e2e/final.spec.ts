import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { e2eDatabaseUrl, e2eOrigin } from './env';
import { nickname, registerAndStart } from './helpers';

const require = createRequire(resolve(process.cwd(), 'server', 'package.json'));
const pg = require('pg') as typeof import('pg');

test('dos finalistas juegan la misma final y la pantalla anuncia el resultado', async ({ browser }) => {
  const database = new pg.Client({ connectionString: e2eDatabaseUrl });
  await database.connect();
  await database.query(`DELETE FROM "FinalRound" WHERE "eventId" = 'event-demo-2026'`);
  await database.query(
    `UPDATE "Event" SET status = 'QUALIFYING_ACTIVE', "numberOfFinalists" = 20, "numberOfFinalQuestions" = 10 WHERE id = 'event-demo-2026'`,
  );
  const questions = await database.query<{ id: string }>(
    `SELECT id FROM "Question" WHERE "eventId" = 'event-demo-2026' AND status = 'published' ORDER BY id ASC LIMIT 10`,
  );
  expect(questions.rows).toHaveLength(10);

  const secret = JSON.parse(readFileSync(resolve(process.cwd(), 'e2e', '.runtime-admin.json'), 'utf8')) as {
    username: string;
    password: string;
  };
  const firstLabel = nickname('FinA');
  const secondLabel = nickname('FinB');

  const firstContext = await browser.newContext({ baseURL: e2eOrigin });
  const secondContext = await browser.newContext({ baseURL: e2eOrigin });
  const outsiderContext = await browser.newContext({ baseURL: e2eOrigin });
  const adminContext = await browser.newContext({ baseURL: e2eOrigin });
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();
  const outsider = await outsiderContext.newPage();
  const admin = await adminContext.newPage();

  try {
    const { nickname: firstName } = await registerAndStart(first, firstLabel);
    const { nickname: secondName } = await registerAndStart(second, secondLabel);
    await registerOnly(outsider, nickname('FinNo'));
    await finishQualifying(first);
    await finishQualifying(second);

    await admin.goto('/admin/login');
    await admin.getByLabel('Usuario').fill(secret.username);
    await admin.getByLabel('Contraseña').fill(secret.password);
    await admin.getByRole('button', { name: 'Entrar' }).click();
    await expect(admin.getByRole('heading', { name: 'Resumen' })).toBeVisible();

    const prepared = await admin.evaluate(async (ids) => {
      const headers = { 'Content-Type': 'application/json', 'X-Quiz-Client': 'web' };
      const selection = await fetch('/api/v1/admin/final-selection', {
        method: 'PUT',
        credentials: 'include',
        headers,
        body: JSON.stringify({ questionIds: ids }),
      });
      const confirmed = await fetch('/api/v1/admin/final/finalists', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: '{}',
      });
      const closed = await fetch('/api/v1/admin/events/event-demo-2026/transition', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ to: 'QUALIFYING_CLOSED' }),
      });
      const ready = await fetch('/api/v1/admin/final/prepare', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ questionTimeSeconds: 30 }),
      });
      return { selection: selection.status, confirmed: confirmed.status, closed: closed.status, ready: ready.status };
    }, questions.rows.map((row) => row.id));
    expect(prepared).toEqual({ selection: 200, confirmed: 200, closed: 200, ready: 200 });

    await first.goto('/final');
    await second.goto('/final');
    await outsider.goto('/final');
    const rankingContext = await browser.newContext({ baseURL: e2eOrigin });
    const ranking = await rankingContext.newPage();
    await ranking.goto('/ranking-final');
    await expect(outsider.getByText('Termina la clasificatoria')).toBeVisible();
    await expect(outsider.getByTestId('final-option')).toHaveCount(0);
    await expect(first.getByTestId('final-lobby')).toBeVisible();
    await expect(ranking.getByText(firstName)).toBeVisible();

    admin.on('dialog', (dialog) => void dialog.accept());
    await admin.goto('/admin/final/control');
    await admin.getByRole('button', { name: 'Iniciar final' }).click();
    await expect(first.getByTestId('final-countdown')).toBeVisible();
    await expect(second.getByTestId('final-countdown')).toBeVisible();

    for (let step = 0; step < 10; step += 1) {
      await expect(first.getByTestId('final-prompt')).toBeVisible({ timeout: 15_000 });
      await expect(second.getByTestId('final-prompt')).toBeVisible();
      const prompt = await first.getByTestId('final-prompt').innerText();
      expect(await second.getByTestId('final-prompt').innerText()).toBe(prompt);
      await first.getByTestId('final-option').first().click();
      await second.getByTestId('final-option').first().click();
      await expect(first.getByTestId('final-registered')).toBeVisible();
      await expect(first.getByTestId('final-reveal')).toBeVisible({ timeout: 40_000 });
      await expect(ranking.getByTestId('final-ranking')).toContainText(firstName);
      await expect(ranking.getByTestId('final-ranking')).toContainText(secondName);
      if (step < 9) await admin.getByRole('button', { name: 'Siguiente pregunta' }).click();
    }

    await admin.getByRole('button', { name: 'Finalizar final' }).click();
    await expect(ranking.getByTestId('final-outcome')).toBeVisible({ timeout: 10_000 });
    await expect(first.getByTestId('final-outcome')).toBeVisible();
    await rankingContext.close();
  } finally {
    await database.query(`DELETE FROM "FinalRound" WHERE "eventId" = 'event-demo-2026'`);
    await database.query(
      `UPDATE "Event" SET status = 'QUALIFYING_ACTIVE', "numberOfFinalists" = 20 WHERE id = 'event-demo-2026'`,
    );
    await database.end();
    await firstContext.close();
    await secondContext.close();
    await outsiderContext.close();
    await adminContext.close();
  }
});

async function registerOnly(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Español' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Correo').fill(`${name}@icmab.es`);
  await page.getByRole('radio', { name: 'Investigación', exact: true }).click();
  await page.getByRole('button', { name: 'Registrarme' }).click();
  await expect(page.getByTestId('recovery-code')).toBeVisible();
}

async function finishQualifying(page: Page): Promise<void> {
  const result = await page.evaluate(async () => {
    const headers = { 'Content-Type': 'application/json', 'X-Quiz-Client': 'web' };
    for (let step = 0; step < 15; step += 1) {
      const current = await fetch('/api/v1/game/current', { credentials: 'include', headers }).then((response) => response.json());
      const answered = await fetch('/api/v1/game/answer', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ questionId: current.question.id, optionId: current.question.options[0].id }),
      });
      if (!answered.ok) return answered.status;
      if (step < 14) {
        const advanced = await fetch('/api/v1/game/advance', { method: 'POST', credentials: 'include', headers, body: '{}' });
        if (!advanced.ok) return advanced.status;
      }
    }
    return 200;
  });
  expect(result).toBe(200);
}
