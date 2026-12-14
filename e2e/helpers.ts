import { expect, type Page } from '@playwright/test';

const CODE_PATTERN = /^QZ-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}(?:-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}){2}$/;

export function nickname(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}`.slice(0, 20);
}

export async function registerAndStart(page: Page, label: string): Promise<{ code: string; nickname: string }> {
  await page.goto('/');
  await expect(page.getByRole('radio', { name: 'Español' })).toBeVisible();
  await page.getByRole('radio', { name: 'Español' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Correo').fill(`${label}@icmab.es`);
  await page.getByRole('radio', { name: 'Investigación', exact: true }).click();
  await page.getByRole('button', { name: 'Registrarme' }).click();

  const codeLocator = page.getByTestId('recovery-code');
  await expect(codeLocator).toBeVisible();
  const code = (await codeLocator.innerText()).trim();
  const assigned = (await page.getByTestId('player-nickname').innerText()).trim();
  expect(code).toMatch(CODE_PATTERN);

  await page.getByRole('button', { name: 'Copiar código' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  if (copied) expect(copied).toBe(code);

  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return { code, nickname: assigned };
}

export async function answerAndAdvance(page: Page, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    const progress = page.getByText(/Pregunta \d+ de 15/);
    const current = (await progress.innerText()).trim();
    await page.getByRole('group', { name: 'Respuestas' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Siguiente pregunta' }).click();
    await expect(progress).not.toHaveText(current);
  }
}

export async function readTimer(page: Page): Promise<number> {
  const text = await page.getByTestId('game-timer').innerText();
  const match = text.match(/(\d+):(\d{2})/);
  if (!match?.[1] || !match[2]) throw new Error('No se pudo leer el cronómetro');
  return Number(match[1]) * 60 + Number(match[2]);
}

export async function capturePlay(page: Page) {
  const answers = page.getByRole('group', { name: 'Respuestas' });
  await expect(answers.getByRole('button').first()).toBeVisible();
  const prompt = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  const options = await answers.getByRole('button').allInnerTexts();
  const progress = (await page.getByText(/Pregunta \d+ de 15/).innerText()).trim();
  const score = (await page.getByText(/Aciertos:/).innerText()).replace(/\s+/g, ' ').trim();
  const timer = await readTimer(page);
  const me = await page.evaluate(async () => {
    const response = await fetch('/api/v1/sessions/me', {
      credentials: 'include',
      headers: { 'X-Quiz-Client': 'web' },
    });
    return response.json() as {
      participant: { nickname: string; departmentId: string; language: string };
      session: { answeredCount: number; currentQuestionIndex: number; startedAt: string | null; status: string };
      question: { id: string; prompt: string; options: { id: string; text: string }[] } | null;
    };
  });
  return { prompt, options: options.map((option) => option.trim()), progress, score, timer, me };
}

export async function recoverWithCode(page: Page, code: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Recuperar partida/ }).click();
  await page.getByLabel('Código de recuperación').fill(code);
  await page.getByRole('button', { name: 'Recuperar', exact: true }).click();
}
