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
