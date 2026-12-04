// Pictures only. Runs when SHOTS names a folder.
import { test } from '@playwright/test';
import path from 'node:path';

const shots = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
test.skip(!shots, 'set SHOTS to a folder to take the pictures');

const ready = async (page, url) => { await page.goto(url); await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 }); };

for (const palette of ['chart', 'night', 'storm']) {
  test(`palette ${palette}`, async ({ page }) => {
    await ready(page, `/?palette=${palette}`);
    await page.locator('#findings .card[data-kind="fact_skipped"]').getByRole('button', { name: 'Show the route' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(shots, 'palettes', `palette-${palette}.png`) });
  });
}

test('query shown', async ({ page }) => {
  await ready(page, '/');
  const c = page.locator('#findings .card[data-kind="gate_lock"]');
  await c.scrollIntoViewIfNeeded();
  await c.getByRole('button', { name: 'Show the route' }).click();
  await c.getByRole('button', { name: 'Show the query' }).click();
  await c.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(shots, '07-gate-query.png') });
});

test('reader in the fog', async ({ page }) => {
  await ready(page, '/?tab=read');
  for (const name of ['Take the cliff path', 'Climb the cliff path', 'Follow the edge into the fog', 'Keep going', 'Go left']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(shots, '08-reader-fog-trap.png') });
});

test('whole map', async ({ page }) => {
  await ready(page, '/');
  await page.getByRole('button', { name: 'Fit' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, '09-whole-map.png') });
});

test('phone reader', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ready(page, '/?tab=read');
  await page.getByRole('button', { name: 'Check the slipway' }).click();
  await page.getByRole('button', { name: 'Go into the boathouse' }).click();
  await page.locator('#pane-read').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(shots, '10-phone-gate.png') });
  await page.close();
});
