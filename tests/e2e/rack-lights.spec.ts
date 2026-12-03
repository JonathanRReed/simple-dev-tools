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

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'RACK_LIGHT_5e1a', iat: 1700000000 })}.c2lnbmF0dXJl`;
const SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

// A tool's own bundle loads after navigation; allow for a busy local server.
const TOOL_READY = { timeout: 20_000 };

const slot = (page: Page) => page.getByRole('textbox', { name: 'Paste content or type a tool name' });
const rack = (page: Page) => page.getByRole('region', { name: /All \d+ tools/ });
const key = (page: Page, name: string) => rack(page).getByRole('link', { name, exact: true });

/** The titles of the rack keys that are lit right now. */
async function litKeys(page: Page): Promise<string[]> {
  return rack(page)
    .locator('a[data-lit="true"]')
    .evaluateAll((links) => links.map((link) => link.lastElementChild?.textContent?.trim() ?? '').sort());
}

test('the rack lights the keys for what was pasted', async ({ page }) => {
  await page.goto('/');
  await expect(key(page, 'JSON Workbench')).toBeVisible();
  expect(await litKeys(page)).toEqual([]);

  const cases: [string, string[]][] = [
    [TOKEN, ['Security & Tokens']],
    ['{ "team": "Platform", "active": true }', ['JSON Workbench']],
    ['*/15 9-17 * * 1-5', ['IDs & Scheduling']],
    ['#e1bb62', ['Color & Contrast']],
    ['https://example.com/search?q=rack&page=2', ['API Snippet Generator', 'Querystring Editor']],
  ];
  for (const [text, keys] of cases) {
    await slot(page).fill(text);
    await expect.poll(() => litKeys(page)).toEqual(keys);
  }
  await expect(rack(page).getByText('Matches what you pasted', { exact: true })).toBeVisible();
  await expect(key(page, 'Querystring Editor')).toHaveAccessibleDescription(
    'Matches what you pasted: URL with a query string'
  );

  // Plain text is not a match, and clearing the box puts every light out.
  await slot(page).fill('just some ordinary words to think about');
  await expect(page.getByText('That reads as plain text.')).toBeVisible();
  expect(await litKeys(page)).toEqual([]);
  await slot(page).fill('#e1bb62');
  await expect.poll(() => litKeys(page)).toEqual(['Color & Contrast']);
  await page.getByRole('button', { name: 'Clear', exact: true }).first().click();
  await expect.poll(() => litKeys(page)).toEqual([]);
  await expect(rack(page).getByText('Matches what you pasted', { exact: true })).toHaveCount(0);
});

test('a lit key opens the tool with the text in the box now, and leaves nothing behind', async ({ page }) => {
  const seen: string[] = [];
  page.on('request', (request) => seen.push(request.url() + (request.postData() ?? '')));

  await page.goto('/');
  await slot(page).fill(TOKEN);
  await expect(key(page, 'Security & Tokens')).toHaveAttribute('data-lit', 'true');
  await key(page, 'Security & Tokens').click();
  await expect(page).toHaveURL(/\/studio\/security\/$/);
  await expect(page.getByRole('textbox', { name: 'JWT token', exact: true })).toHaveValue(TOKEN, TOOL_READY);
  expect(page.url()).not.toContain('#');
  expect(await page.evaluate(() => window.sessionStorage.getItem('sdt:handoff'))).toBeNull();
  expect(seen.some((entry) => entry.includes('RACK_LIGHT'))).toBe(false);
});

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

test('the rack shows recent tools again once the box is cleared', async ({ page }) => {
  await page.goto('/tools/color/');
  await expect(page.getByRole('textbox', { name: 'CSS color', exact: true })).toBeVisible(TOOL_READY);
  await page.goto('/');
  await expect(rack(page).getByText('Opened recently')).toBeVisible();
  await slot(page).fill(TOKEN);
  await expect(rack(page).getByText('Matches what you pasted', { exact: true })).toBeVisible();
  await expect(rack(page).getByRole('img', { name: 'Opened recently' })).toHaveCount(0);
  await slot(page).press('Escape');
  await expect(rack(page).getByRole('img', { name: 'Opened recently' })).toHaveCount(1);
  expect(await litKeys(page)).toEqual([]);
});

test('a lit key opens from its letter when focus is not in a field', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'Key shortcuts are a hardware-keyboard feature');
  await page.goto('/');
  await slot(page).fill('#e1bb62');
  await expect(key(page, 'Color & Contrast')).toHaveAttribute('data-lit', 'true');
  await page.locator('h1').click();
  await page.keyboard.press('g');
  await expect(page).toHaveURL(/\/tools\/color\/$/);
  await expect(page.getByRole('textbox', { name: 'CSS color', exact: true })).toHaveValue('#e1bb62', TOOL_READY);
});

test('a pasted sha256sum line puts only the digest in Expected and waits for the file', async ({ page }) => {
  await page.goto('/');
  await slot(page).fill(`${SHA256}  release.tar.gz`);
  await expect(page.getByRole('group', { name: 'Suggestions' }).getByRole('button', { name: /SHA-256 checksum/ })).toBeVisible();
  await expect.poll(() => litKeys(page)).toEqual(['File Hash Checker']);
  await key(page, 'File Hash Checker').click();
  await expect(page).toHaveURL(/\/tools\/hash\/$/);
  await expect(page.getByRole('textbox', { name: 'Expected digest' })).toHaveValue(SHA256, TOOL_READY);
  await expect(page.getByRole('tab', { name: 'File' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Drop release.tar.gz here')).toBeVisible();
  await expect(page.getByText('64 hex characters, so this checks against SHA-256.')).toBeVisible();
  expect(page.url()).not.toContain('#');
});
