import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const planted = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'planted.json'), 'utf8'));
const shots = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };

async function open(page, url = '/') {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForSelector('body[data-ready]', { timeout: 60000 });
  expect(await page.getAttribute('body', 'data-ready')).toBe('1');
  return errors;
}

test('the page shows the same graph and the same loose ends as the store', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#counter')).toContainText(`${planted.findings.length} loose ends in ${planted.scenes} scenes`);
  await expect(page.locator('.scene-node')).toHaveCount(planted.scenes);
  const got = await page.locator('#findings .card').evaluateAll((cs) => cs.map((c) => [c.dataset.kind, c.dataset.scene || null, c.dataset.fact || null]));
  expect(got).toEqual(planted.findings);
  await shot(page, '01-first-view');
  expect(errors).toEqual([]);
});

test('a click on a loose end lights its route on the map', async ({ page }) => {
  await open(page);
  const trap = page.locator('#findings .card[data-kind="trap"][data-scene="fog-3"]');
  await trap.getByRole('button', { name: 'Show the route' }).click();
  await expect(page.locator('.scene-node.lit')).toHaveCount(6);
  expect(await page.locator('.edge.lit').count()).toBeGreaterThanOrEqual(5);
  await shot(page, '02-route-lit');
  await page.locator('#findings .card[data-kind="fact_skipped"]').getByRole('button', { name: 'Show the query' }).click();
  await expect(page.locator('#findings .card[data-kind="fact_skipped"] pre')).toContainText('31-remove-setters'.length ? 'DETACH DELETE' : '');
});

test('reading from the start can fall into the fog trap and meet an unset fact', async ({ page }) => {
  await open(page, '/?tab=read');
  await page.getByRole('button', { name: 'Take the cliff path' }).click();
  await page.getByRole('button', { name: 'Climb the cliff path' }).click();
  await page.getByRole('button', { name: 'Follow the edge into the fog' }).click();
  await expect(page.locator('#scene .warn')).toContainText('no way on leads to any ending');
  await page.getByRole('button', { name: 'Start again' }).click();
  for (const name of ['Take the cliff path', 'Climb the cliff path', 'Keep climbing', 'Go down to the lighthouse', 'Go inside', 'Climb the stairs', 'Keep climbing', 'Climb to the gallery']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  await expect(page.locator('#scene .var.unset')).toHaveText('$keeper_name');
  await shot(page, '03-reader-unset-fact');
});

test('what if: cutting the lighthouse door makes new loose ends, and nothing is saved', async ({ page }) => {
  await open(page, '/?tab=whatif');
  await page.locator('#cutscene').selectOption('lighthouse-door');
  await page.getByRole('button', { name: 'Check without this scene' }).click();
  await expect(page.locator('#whatifout h4')).toContainText('new loose ends');
  const n = Number((await page.locator('#whatifout h4').textContent()).match(/: (\d+) new/)[1]);
  expect(n).toBeGreaterThan(5);
  await shot(page, '04-whatif-cut');
  await page.getByRole('tab', { name: 'Loose ends' }).click();
  await expect(page.locator('#findings .card')).toHaveCount(planted.findings.length);
});

test('freeze test: a runaway query is stopped and the page still answers', async ({ page }) => {
  await open(page, '/?tab=ask');
  await page.locator('#cypher').fill('UNWIND range(1, 200000000) AS i WITH i WHERE i % 7 = 3 RETURN count(*) AS n');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.locator('#askstatus')).toContainText('no answer in 2 seconds', { timeout: 15000 });
  expect(Date.now() - t0).toBeLessThan(8000);
  await page.getByRole('button', { name: 'Which scenes can no reader reach?' }).click();
  await expect(page.locator('#askout td')).toHaveText(['old-letter', 'smugglers-cove'], { timeout: 15000 });
  await page.locator('#search').fill('lamp oil');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('#askout td').first()).toHaveText('lamp-room');
  await shot(page, '05-ask-search');
});

test('fits a small phone with no sideways scroll', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await open(page);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
  await shot(page, '06-phone');
  await page.close();
});
