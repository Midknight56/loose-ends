import { test } from '@playwright/test';
test.skip(!process.env.TIMING, 'set TIMING=1');
test('timing', async ({ page }) => {
  const t0 = Date.now();
  await page.goto('/');
  await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 });
  console.log('READY_MS', Date.now() - t0);
  await page.getByRole('tab', { name: 'What if' }).click();
  const t1 = Date.now();
  await page.getByRole('button', { name: 'Check without this scene' }).click();
  await page.waitForSelector('#whatifout h4');
  console.log('WHATIF_MS', Date.now() - t1);
});
