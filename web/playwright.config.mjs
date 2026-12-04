import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 120000,
  use: { baseURL: 'http://127.0.0.1:4173', headless: true, launchOptions: { args: ['--mute-audio'] } },
  webServer: { command: 'node serve.mjs 4173' + (process.env.RED ? ' --red' : ''), url: 'http://127.0.0.1:4173/relate/relate.js', reuseExistingServer: false, timeout: 20000 },
});
