import { defineConfig, devices } from '@playwright/test';

// Checks a deployed copy: LIVE_URL=https://your-site npm run test:live
const baseURL = process.env['LIVE_URL'];
if (baseURL === undefined || baseURL === '') {
  throw new Error('Set LIVE_URL to the address of the deployed site.');
}

export default defineConfig({
  testDir: 'e2e-live',
  globalSetup: './e2e-live/wait-until-live.ts',
  reporter: 'list',
  timeout: 120_000,
  use: { baseURL },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
});
