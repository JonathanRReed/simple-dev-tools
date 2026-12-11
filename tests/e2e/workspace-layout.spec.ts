import { expect, test } from '@playwright/test';

test('reduced motion keeps the entire Mermaid drawing inside its viewBox', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/mermaid/');
  const svg = page.getByRole('img', { name: 'Rendered Mermaid diagram' }).locator('svg').first();
  await expect(svg).toBeVisible({ timeout: 20_000 });
  const fits = await svg.evaluate((element: SVGSVGElement) => {
    const drawing = element.getBBox();
    const box = element.viewBox.baseVal;
    return drawing.width > 0 && drawing.height > 0 &&
      drawing.x >= box.x && drawing.y >= box.y &&
      drawing.x + drawing.width <= box.x + box.width &&
      drawing.y + drawing.height <= box.y + box.height;
  });
  expect(fits).toBe(true);
});

test('import leaves the first line of source visible and opens a usable result', async ({ page }) => {
  await page.goto('/tools/json/');
  const source = page.getByRole('textbox', { name: 'Source', exact: true });
  const button = page.getByRole('button', { name: 'Import file', exact: true });
  const chooser = page.waitForEvent('filechooser');
  await button.click();
  await (await chooser).setFiles({
    name: 'example.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"team":{"name":"Orchid"}}'),
  });
  await expect(source).toHaveValue('{"team":{"name":"Orchid"}}');
  await expect(page.locator('pre').first()).toContainText('Orchid');
  const editorBox = await source.boundingBox();
  const importBox = await button.boundingBox();
  expect(importBox!.y + importBox!.height).toBeLessThanOrEqual(editorBox!.y);
  await page.getByRole('textbox', { name: 'Path query' }).fill('team.name');
  await expect(page.getByRole('button', { name: 'Copy Resolved value' })).toBeEnabled();
  await expect(page.locator('pre').last()).toHaveText('"Orchid"');
});

test('Markdown preview distinguishes numbered and bulleted lists', async ({ page }) => {
  await page.goto('/tools/markdown/');
  await page.getByRole('textbox', { name: 'Markdown source' }).fill('1. One\n2. Two\n\n- Apple\n- Plum');
  const preview = page.getByRole('region', { name: /Rendered markdown preview/ });
  await expect(preview.locator('ol')).toHaveCSS('list-style-type', 'decimal');
  await expect(preview.locator('ul')).toHaveCSS('list-style-type', 'disc');
});

test('the palette has a visible close control and leaves the tool open', async ({ page }) => {
  await page.goto('/tools/json/');
  await page.getByRole('button', { name: /^Search or paste/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Command palette' });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON Workbench');
});

test('the color preview uses the contrast checker backdrop in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/tools/color/');
  await page.getByRole('textbox', { name: 'CSS color', exact: true }).fill('rgba(0, 0, 0, 0.2)');
  const preview = page.getByRole('img', { name: /^Color preview/ });
  await expect(preview).toHaveCSS('background-color', 'rgb(204, 204, 204)');
  await expect(preview).toHaveCSS('color', 'rgb(0, 0, 0)');
});

test('highlighted matches stay at the caret after editing a scrolled field', async ({ page }) => {
  await page.goto('/tools/regex/');
  await page.locator('#regex-pattern').fill('sample');
  const field = page.locator('#regex-test');
  await field.fill('sample line\n'.repeat(80));
  const mirror = field.locator('..').locator('div[aria-hidden="true"]');
  await expect(mirror.locator('mark')).toHaveCount(80);
  await field.focus();
  await field.press('ControlOrMeta+End');
  await field.evaluate((element: HTMLTextAreaElement) => {
    element.setSelectionRange(element.value.length, element.value.length);
    element.scrollTop = element.scrollHeight;
  });
  await expect.poll(() => field.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await field.pressSequentially('sample');
  await expect(mirror.locator('mark')).toHaveCount(81);
  await expect.poll(async () => Math.abs(
    await mirror.evaluate(element => element.scrollTop) - await field.evaluate(element => element.scrollTop)
  )).toBeLessThanOrEqual(1);
});
