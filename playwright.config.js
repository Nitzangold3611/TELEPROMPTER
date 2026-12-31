import { defineConfig } from '@playwright/test';

// Tests run against a local copy only.
export default defineConfig({
  testDir: 'tests',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL: 'http://localhost:8123', channel: 'chrome', locale: 'he-IL' },
  webServer: { command: 'python3 -m http.server 8123 --directory site', url: 'http://localhost:8123', reuseExistingServer: true },
});
