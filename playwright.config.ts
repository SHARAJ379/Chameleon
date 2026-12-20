import { defineConfig, devices } from '@playwright/test';

const isCI = process.env['CI'] !== undefined;
const baseURL = 'http://localhost:4173';

// Runs against the production build, served with the production headers. Run `npm run build` first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Snapshots are off because the recorder fetches blob: images, which the security policy blocks.
  use: { baseURL, trace: { mode: 'retain-on-failure', snapshots: false } },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        // Otherwise Firefox opens downloaded WebP and AVIF files itself, and tests never see them.
        launchOptions: {
          firefoxUserPrefs: { 'browser.download.viewableInternally.enabledTypes': '' },
        },
      },
    },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: !isCI,
  },
});
