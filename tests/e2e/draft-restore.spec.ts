import { expect, test } from '@playwright/test';

import { encodeShareState } from '../../src/lib/share';

const restoreKey = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: 'Restore earlier draft', exact: true });

test('a share link keeps the saved draft and Restore earlier draft puts it back', async ({ page }) => {
  const source = page.getByRole('textbox', { name: 'Source', exact: true });
  await page.goto('/tools/json/');
  await source.fill('{"mine":1}');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sdt:json:source'))).toBe('{"mine":1}');
  await expect(restoreKey(page)).toHaveCount(0);

  await page.goto('about:blank');
  await page.goto(`/tools/json/#s=${encodeShareState({ src: '{"shared":1}' })}`);
  await expect(source).toHaveValue('{"shared":1}');
  await expect(restoreKey(page)).toBeVisible();

  // A later plain visit still offers it.
  await page.goto('about:blank');
  await page.goto('/tools/json/');
  await restoreKey(page).click();
  await expect(source).toHaveValue('{"mine":1}');
  await expect(page.getByRole('status').filter({ hasText: 'Earlier draft restored' })).toBeVisible();

  await page.reload();
  await expect(source).toHaveValue('{"mine":1}');
  await expect(restoreKey(page)).toHaveCount(0);
});

test('a launcher handoff keeps the saved draft and never reaches the URL', async ({ page }) => {
  await page.goto('/tools/markdown/');
  await page.locator('#md-source').fill('# my draft');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sdt:markdown:source'))).toBe('# my draft');

  await page.goto('/');
  const slot = page.getByRole('textbox', { name: /^Paste content/ });
  await slot.fill('# Other\n\n- a\n- b');
  await slot.press('Enter');
  await expect(page).toHaveURL(/\/tools\/markdown\/$/);
  await expect(page.locator('#md-source')).toHaveValue('# Other\n\n- a\n- b');
  expect(new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).search).toBe('');

  await restoreKey(page).click();
  await expect(page.locator('#md-source')).toHaveValue('# my draft');
});

test('reloading a page opened from a share link keeps the edits and the earlier draft', async ({ page }) => {
  const source = page.locator('#md-source');
  await page.goto('/tools/markdown/');
  await source.fill('# draft A');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sdt:markdown:source'))).toBe('# draft A');

  await page.goto('about:blank');
  await page.goto(`/tools/markdown/#s=${encodeShareState({ md: '# link B' })}`);
  await expect(source).toHaveValue('# link B');
  await source.fill('# edited C');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sdt:markdown:source'))).toBe('# edited C');

  // The link is still in the address bar, but this is the same arrival.
  await page.reload();
  await expect(source).toHaveValue('# edited C');
  await restoreKey(page).click();
  await expect(source).toHaveValue('# draft A');
});

test('a pasted token is not read again after going Home and straight back', async ({ page }) => {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'ONCE_ONLY_7c2' })}.c2lnbmF0dXJl`;
  const field = page.getByRole('textbox', { name: 'JWT token', exact: true });

  // A plain visit shows the tool's own sample token.
  await page.goto('/studio/security/');
  await expect(field).toBeVisible({ timeout: 20_000 });
  const plainVisit = await field.inputValue();
  expect(plainVisit).not.toBe(token);

  await page.goto('/');
  const slot = page.getByRole('textbox', { name: /^Paste content/ });
  await slot.fill(token);
  await slot.press('Enter');
  await expect(page).toHaveURL(/\/studio\/security\/$/);
  await expect(field).toHaveValue(token, { timeout: 20_000 });

  // Home, then forward again well inside the old three second window, without pasting.
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/studio\/security\/$/);
  await expect(field).toBeVisible({ timeout: 20_000 });
  await expect(field).toHaveValue(plainVisit);
});

// Regex Lab keeps nothing between loads, so after a reload the link is the only copy of what it showed.
test('reloading a share link in a tool that saves nothing shows the shared content again', async ({ page }) => {
  await page.goto(`/tools/regex/#s=${encodeShareState({ p: 'shared-(\\d+)', f: 'g', t: 'shared-42 here' })}`);
  await expect(page.locator('#regex-pattern')).toHaveValue('shared-(\\d+)');
  await expect(page.locator('#regex-test')).toHaveValue('shared-42 here');

  await page.reload();
  await expect(page.locator('#regex-pattern')).toHaveValue('shared-(\\d+)');
  await expect(page.locator('#regex-test')).toHaveValue('shared-42 here');
});

// The cron line has its own Reset, so a kept earlier draft can be let go without restoring it.
test('Reset on the cron line lets go of a displaced draft', async ({ page }) => {
  await page.goto('/tools/ids-cron/');
  await page.getByRole('tab', { name: /cron/i }).click();
  const line = page.locator('#cron-input');
  await line.fill('0 9 * * 1');
  await expect.poll(() => page.evaluate(() => Object.values({ ...localStorage }).includes('0 9 * * 1'))).toBe(true);

  await page.goto('about:blank');
  await page.goto(`/tools/ids-cron/#s=${encodeShareState({ tab: 'cron', cron: '30 2 * * *' })}`);
  await expect(restoreKey(page)).toBeVisible();

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(restoreKey(page)).toHaveCount(0);
  await expect(line).toHaveValue('*/5 * * * *');
});
