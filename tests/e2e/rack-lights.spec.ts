import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Start clean once per test, but keep what later pages save (recent tools).
  await page.addInitScript(() => {
    if (window.name === 'rack-lights') return;
    window.name = 'rack-lights';
    window.localStorage.clear();
  });
});

type Page = import('@playwright/test').Page;

// A tool's own bundle loads after navigation; allow for a busy local server.
const TOOL_READY = { timeout: 20_000 };

const slot = (page: Page) => page.getByRole('textbox', { name: 'Paste content or type a tool name' });
const rack = (page: Page) => page.getByRole('region', { name: /All \d+ tools/ });
const key = (page: Page, name: string) => rack(page).getByRole('link', { name, exact: true });

test('replacing the text right before pressing sends the new text', async ({ page }) => {
  await page.goto('/');
  await slot(page).fill('{ "version": "A" }');
  await expect(key(page, 'JSON Workbench')).toHaveAttribute('data-lit', 'true');
  // B goes in and the key is pressed before the rack has caught up.
  await slot(page).fill('{ "version": "B" }');
  await key(page, 'JSON Workbench').click();
  await expect(page).toHaveURL(/\/tools\/json\/$/);
  await expect(page.getByRole('textbox', { name: 'Source', exact: true })).toHaveValue('{ "version": "B" }', TOOL_READY);
});
