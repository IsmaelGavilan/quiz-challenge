import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { e2eDatabaseUrl } from './env';
import { nickname, registerAndStart } from './helpers';

const require = createRequire(resolve(process.cwd(), 'server', 'package.json'));
const pg = require('pg') as typeof import('pg');

test('el administrador entra, publica una pregunta, consulta datos y cierra sesión sin cortar la partida', async ({ page }) => {
  const secret = JSON.parse(readFileSync(resolve(process.cwd(), 'e2e', '.runtime-admin.json'), 'utf8')) as {
    username: string;
    password: string;
  };
  const player = nickname('AdminPlay');
  const prompt = `Pregunta e2e ${Date.now().toString(36)}`;
  const department = `Depto ${Date.now().toString(36)}`;

  await registerAndStart(page, player);
  await page.goto('/admin/login');
  await page.getByLabel('Usuario').fill(secret.username);
  await page.getByLabel('Contraseña').fill(secret.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();

  await page.goto('/play');
  await expect(page.getByText(/Pregunta \d+ de 15/)).toBeVisible();

  await page.goto('/admin/questions/new');
  await page.getByLabel('Categoría').selectOption({ index: 1 });
  for (const language of ['Español', 'Català', 'English']) {
    await page.getByRole('tab', { name: language }).click();
    await page.getByLabel('Enunciado').fill(`${prompt} ${language}`);
    await page.getByLabel('Opción A').fill('Uno');
    await page.getByLabel('Opción B').fill('Dos');
    await page.getByLabel('Opción C').fill('Tres');
  }
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page).toHaveURL(/\/admin\/questions\/q-/);

  const database = new pg.Client({ connectionString: e2eDatabaseUrl });
  await database.connect();
  const stored = await database.query(`SELECT status FROM "Question" q JOIN "QuestionTranslation" t ON t."questionId" = q.id WHERE t.text = $1 AND t.language = 'es'`, [
    `${prompt} Español`,
  ]);
  expect(stored.rowCount).toBe(1);
  expect(stored.rows[0].status).toBe('published');
  await database.end();

  await page.goto('/admin/departments');
  await page.getByPlaceholder('Nombre').fill(department);
  await page.getByRole('button', { name: 'Crear departamento' }).click();
  await expect(page.getByRole('cell', { name: department })).toBeVisible();

  await page.goto('/admin/participants');
  await expect(page.getByRole('link', { name: player })).toBeVisible();
  await page.goto('/admin/ranking');
  await expect(page.getByRole('heading', { name: 'Ranking' })).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto('/admin/questions');
  await expect(page).toHaveURL(/\/admin\/login$/);

  await page.goto('/play');
  await expect(page.getByText(/Pregunta \d+ de 15/)).toBeVisible();
});
