import { expect, test, type Locator, type Page } from '@playwright/test';
const slowQuery = 'WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1000000000) SELECT sum(x) FROM n;';


// DOM fill can race Android EditContext selection. Use the editor's keymap.
async function replaceSql(page: Page, editor: Locator, text: string) {
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
  await expect(editor).toHaveText(text);
}

test.beforeEach(async ({ page, isMobile }) => {
  if (!isMobile) return;
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
});

test('SQLite runs off-thread, can be cancelled, and recovers with an explicit fresh database', async ({ page, request }) => {
  test.slow();
  const response = await request.get('/sqlite-worker.js');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-security-policy']).toContain("'wasm-unsafe-eval'");
  expect(response.headers()['content-security-policy']).not.toContain("'unsafe-eval'");
  await page.goto('/sqlite/');
  const sample = page.getByRole('button', { name: 'Load sample', exact: true });
  await expect(sample).toBeEnabled({ timeout: 20000 });
  await sample.click();
  await expect(page.getByText('4 rows', { exact: true })).toBeVisible();
  const editor = page.getByRole('textbox', { name: 'SQL query', exact: true });
  await replaceSql(page, editor, slowQuery);
  await page.getByRole('button', { name: 'Run query', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel and discard database', exact: true }).click();
  await expect(page.getByText(/Query cancelled\. The in-memory database was discarded/)).toBeVisible();
  await expect(sample).toBeEnabled({ timeout: 20000 });
  await replaceSql(page, editor, 'SELECT * FROM users;');
  await page.getByRole('button', { name: 'Run query', exact: true }).click();
  await expect(page.getByText(/no such table: users/)).toBeVisible();
  await sample.click();
  await expect(page.getByText('4 rows', { exact: true })).toBeVisible();
});
