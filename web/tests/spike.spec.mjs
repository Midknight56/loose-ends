import { test, expect } from '@playwright/test';
test('spike: wasm in a worker answers, and the watchdog restarts it', async ({ page }) => {
  page.on('console', (m) => console.log('console:', m.text()));
  await page.goto('/spike/');
  await page.waitForSelector('body[data-done="1"]', { timeout: 60000 });
  const text = await page.locator('#out').textContent();
  console.log(text);
  expect(text).toContain('reach [{"reach":3}]');
  expect(text).toContain('heavy timeout');
  expect(text).toContain('after restart [{"n":4}]');
});
