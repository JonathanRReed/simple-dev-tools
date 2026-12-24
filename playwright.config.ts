import { defineConfig, devices } from '@playwright/test';

const port = 8788;
const skipBuild = process.env.E2E_SKIP_BUILD === '1';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: skipBuild
      ? `bunx wrangler pages dev out --port ${port} --compatibility-date=2026-08-04`
      : `bun run build && bunx wrangler pages dev out --port ${port} --compatibility-date=2026-08-04`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
