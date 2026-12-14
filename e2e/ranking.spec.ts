import { expect, test } from '@playwright/test';
import { answerAndAdvance, nickname, registerAndStart } from './helpers';

test('dos navegadores ven el ranking en directo y la pantalla se recupera al reconectar', async ({ browser }) => {
  const playerContext = await browser.newContext();
  const boardContext = await browser.newContext();
  const player = await playerContext.newPage();
  const board = await boardContext.newPage();
  await board.goto('/ranking');
  await expect(board.getByTestId('ranking-connection')).toHaveText(/En directo/);
  const { nickname: name } = await registerAndStart(player, nickname('Live'));
  await answerAndAdvance(player, 1);
  await expect(board.getByTestId('ranking-board')).toContainText(name);

  await board.evaluate(() => {
    const hook = (window as Window & { __quizRanking?: { disconnect: () => void } }).__quizRanking;
    hook?.disconnect();
  });
  await expect(board.getByTestId('ranking-connection')).toHaveText(/Sin conexión/);
  await expect(board.getByText(/desactualizados/)).toBeVisible();
  await expect(board.getByTestId('ranking-board')).toContainText(name);

  await board.evaluate(() => {
    const hook = (window as Window & { __quizRanking?: { connect: () => void } }).__quizRanking;
    hook?.connect();
  });
  await expect(board.getByTestId('ranking-connection')).toHaveText(/En directo/);
  await expect(board.getByTestId('ranking-board')).toContainText(name);

  await playerContext.close();
  await boardContext.close();
});
