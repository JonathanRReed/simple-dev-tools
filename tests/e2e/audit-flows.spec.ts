import { expect, test } from '@playwright/test';
import { decodeShareState } from '../../src/lib/share';

test('API snippets preserve JSON types and omit common credentials from sharing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/api-snippet/');
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  await page.getByRole('tab', { name: 'Python', exact: true }).click();
  await expect(page.getByRole('tabpanel', { name: 'Python', exact: true })).toContainText('data=payload.encode');
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const params = decodeShareState(new URL(link).hash.slice(3));
  expect(params?.auth).toBeUndefined();
  expect(JSON.stringify(params)).not.toContain('sk_test_51H8xToken');
  expect(params?.body).toContain("O'Brien");
  await page.getByRole('combobox', { name: 'Method', exact: true }).selectOption('GET');
  await expect(page.getByRole('tabpanel', { name: 'Python', exact: true })).not.toContainText('data=payload');
});

test('timestamp units handle ambiguous and fractional epochs and expose UTC', async ({ page }) => {
  await page.goto('/tools/timestamp/');
  await page.getByRole('combobox', { name: 'Input unit', exact: true }).selectOption('milliseconds');
  await page.getByRole('textbox', { name: 'Moment', exact: true }).fill('1000');
  await expect(page.getByText('1970-01-01T00:00:01.000Z', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Input unit', exact: true }).selectOption('seconds');
  await page.getByRole('textbox', { name: 'Moment', exact: true }).fill('-0.5');
  await expect(page.getByText('1969-12-31T23:59:59.500Z', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Convert to time zone', exact: true }).selectOption('UTC');
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Input unit', exact: true })).toHaveValue('auto');
  await expect(page.getByText('2024-03-14T15:09:26.535Z', { exact: true })).toBeVisible();
});

test('immediate encoder swaps use the current input rather than a previous result', async ({ page }) => {
  await page.goto('/tools/encode-qr/');
  await page.getByRole('tab', { name: 'Base64', exact: true }).click();
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('Hello 🌎 中文');
  await page.getByRole('button', { name: 'Swap', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Base64 output', exact: true })).toHaveValue('Hello 🌎 中文');
  await page.getByRole('tab', { name: 'URL', exact: true }).click();
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('a+b & c');
  await page.getByRole('button', { name: 'Swap', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'URL output', exact: true })).toHaveValue('a+b & c');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('%ZZ');
  await expect(page.getByRole('textbox', { name: 'URL output', exact: true })).toHaveValue('');
});

test('QR formats render and oversized text recovers without a stale image', async ({ page }) => {
  await page.goto('/tools/encode-qr/');
  await page.getByRole('tab', { name: 'QR', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Generated QR code', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption('svg');
  await expect(page.getByRole('img', { name: 'Generated QR code', exact: true }).locator('svg')).toBeVisible();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('a'.repeat(10000));
  await expect(page.getByRole('img', { name: 'Generated QR code', exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('https://example.com/recovered');
  await expect(page.getByRole('img', { name: 'Generated QR code', exact: true })).toBeVisible();
});

test('identifier generation and cron errors remain usable', async ({ page }) => {
  await page.goto('/tools/ids-cron/');
  await page.getByRole('textbox', { name: 'ULID', exact: true }).fill('invalid');
  await expect(page.getByText('A ULID must be exactly 26 characters.', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Cron', exact: true }).click();
  await page.getByRole('button', { name: 'Weekdays 09:00', exact: true }).click();
  await expect(page.getByRole('tabpanel', { name: 'Cron', exact: true })).toContainText('Monday through Friday');
  await page.getByRole('textbox', { name: 'Cron expression', exact: true }).fill('invalid');
  await expect(page.getByRole('tabpanel', { name: 'Cron', exact: true })).toContainText('Validation error');
  await page.getByRole('button', { name: 'Every minute', exact: true }).click();
  await expect(page.getByRole('tabpanel', { name: 'Cron', exact: true })).toContainText('Every minute');
});

test('every diagram template renders and system theme describes the displayed palette', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/mermaid/');
  const templates = [
    ['Flowchart', 'Start'], ['Sequence Diagram', 'Alice'], ['Class Diagram', 'Animal'],
    ['State Diagram', 'Still'], ['Gantt Chart', 'A Gantt Diagram'], ['ER Diagram', 'CUSTOMER'],
    ['Git Graph', 'develop'], ['Pie Chart', 'Dogs'], ['Mindmap', 'Origins'], ['User Journey', 'Make tea'],
  ];
  for (const [name, text] of templates) {
    await page.getByRole('combobox', { name: 'Insert a diagram template' }).selectOption({ label: name });
    await expect(page.getByRole('img', { name: 'Rendered Mermaid diagram' })).toContainText(text, { timeout: 20000 });
  }
  await page.getByRole('button', { name: 'Toggle theme', exact: true }).click();
  // While System is active its row names the palette the device resolved to.
  await page.getByRole('menuitemradio', { name: /^System/ }).click();
  await expect(page.getByRole('menuitemradio', { name: /^System/ })).toHaveText(/System\s*Clay/);
  for (const [label, id] of [['Kiln', 'kiln'], ['Art Deco', 'art-deco'], ['Blueprint', 'blueprint'], ['Rose Pine', 'main'], ['Moon', 'moon'], ['Graphite', 'raycast'], ['Clay', 'clay'], ['Paper', 'paper'], ['Dawn', 'dawn'], ['Hi-Vis', 'hi-vis']]) {
    await page.getByRole('menuitemradio', { name: label, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
  }
});

test('hash verification waits for the current input and ignores results after reset', async ({ page }) => {
  await page.addInitScript(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...args: Parameters<SubtleCrypto['digest']>) => {
      await new Promise(resolve => setTimeout(resolve, 800));
      return digest(...args);
    };
  });
  await page.goto('/tools/hash/');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('abc');
  await page.getByRole('textbox', { name: 'Expected digest', exact: true }).fill('BA7816BF8F01CFEA414140DE5DAE2223 B00361A396177A9CB410FF61F20015AD');
  await expect(page.getByText('No match', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Match', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('changed');
  await expect(page.getByText('Match', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.getByText('All four digests are ready', { exact: true })).toHaveCount(0);
  await page.waitForTimeout(1200);
  await expect(page.getByText('All four digests are ready', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('');
});

test('diff options match their labels and expensive comparisons recover', async ({ page }) => {
  test.slow();
  await page.goto('/tools/diff/');
  await page.getByRole('button', { name: 'Line', exact: true }).click();
  await page.getByRole('textbox', { name: 'Original', exact: true }).fill(' Hello World ');
  await page.getByRole('textbox', { name: 'Changed', exact: true }).fill('hello World');
  await page.getByRole('checkbox', { name: 'Ignore edge whitespace', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Ignore case', exact: true }).check();
  await expect(page.getByText('0 added', { exact: true })).toBeVisible();
  await expect(page.getByText('0 removed', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Original', exact: true }).fill('a\n'.repeat(5000));
  await expect(page.getByText('These texts are too different to compare within the processing limit. Compare smaller sections.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy unified', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy unified', exact: true })).toBeEnabled();
});

test('schema source can explicitly populate generation and rejects circular YAML', async ({ page }) => {
  await page.goto('/studio/schema/');
  await page.getByRole('radio', { name: 'JSON', exact: true }).check();
  await page.getByRole('textbox', { name: 'Schema or OpenAPI source', exact: true }).fill('{"type":"object","properties":{"age":{"type":"integer","minimum":0}},"required":["age"],"additionalProperties":false}');
  await page.getByRole('button', { name: 'Use source as JSON Schema', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'JSON Schema', exact: true })).toHaveValue(/age/);
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'TypeScript output', exact: true })).toHaveValue(/age.*number/);
  await page.getByRole('radio', { name: 'Zod schema', exact: true }).check();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Zod output', exact: true })).toHaveValue(/z\.number\(\)\.int\(\)\.min\(0\)/);
  await expect(page.getByRole('textbox', { name: 'Zod output', exact: true })).toHaveValue(/\.strict\(\)/);
  await page.getByRole('tab', { name: 'Validate', exact: true }).click();
  await page.getByRole('textbox', { name: 'Data', exact: true }).fill('{"age":2}');
  await expect(page.getByText('Valid. Data conforms to the schema.', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Data', exact: true }).fill('{"age":-1}');
  await expect(page.getByText('Valid. Data conforms to the schema.', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Invalid. Data does not conform to the schema.', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByRole('radio', { name: 'YAML', exact: true }).check();
  await page.getByRole('textbox', { name: 'Schema or OpenAPI source', exact: true }).fill('a: &a\n  self: *a');
  await expect(page.getByText(/Circular YAML aliases cannot be converted/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use source as JSON Schema', exact: true })).toHaveCount(0);
});

test('JSON tools never silently round large request identifiers', async ({ page }) => {
  const body = '{"id":9007199254740993,"fraction":0.1234567890123456789}';
  await page.goto('/tools/json/');
  await page.getByRole('textbox', { name: 'Source', exact: true }).fill(body);
  await expect(page.getByText(/number outside JavaScript’s safe integer range/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Format', exact: true })).toBeDisabled();
  await expect(page.getByRole('textbox', { name: 'Source', exact: true })).toHaveValue(body);
  await page.goto('/api-snippet/');
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  await page.getByRole('textbox', { name: 'Request body (JSON)', exact: true }).fill(body);
  await page.getByRole('tab', { name: 'JS fetch', exact: true }).click();
  const code = await page.getByRole('tabpanel', { name: 'JS fetch', exact: true }).locator('pre').innerText();
  const { runInNewContext } = await import('node:vm');
  let transmitted = '';
  await runInNewContext(code, { fetch: async (_url: string, init: { body: string }) => { transmitted = init.body; return { json: async () => ({}) }; }, console: { log() {} } });
  expect(transmitted).toBe(body);
  await page.getByRole('tab', { name: 'Python', exact: true }).click();
  await expect(page.getByRole('tabpanel', { name: 'Python', exact: true })).toContainText('9007199254740993');
  await expect(page.getByRole('tabpanel', { name: 'Python', exact: true })).toContainText('data=payload.encode');
});

test('legacy regex links remove query text after hydration', async ({ page }) => {
  await page.goto('/tools/regex/?p=hello&t=hello-secret&r=world');
  await expect(page.getByRole('textbox', { name: 'Test String', exact: true })).toHaveValue('hello-secret');
  await expect(page).not.toHaveURL(/hello-secret/);
});

test('Markdown removes form and background media while keeping readonly task checkboxes', async ({ page }) => {
  await page.goto('/tools/markdown/');
  await page.getByRole('textbox').first().fill('- [x] Complete\n\n<input type="image" src="https://example.com/track">\n<table background="https://example.com/track"><tr><td>Safe table</td></tr></table>\n<form action="https://example.com/track"><button>Send</button></form>');
  const preview = page.getByRole('region', { name: /Rendered markdown preview/i });
  await expect(preview.getByText('Safe table')).toBeVisible();
  await expect(preview.locator('input[type=image], form, button, [background], [src]')).toHaveCount(0);
  await expect(preview.locator('input[type=checkbox]')).toBeChecked();
  await expect(preview.locator('input[type=checkbox]')).toBeDisabled();
});

test('Types uses the latest large OpenAPI spec before the edit debounce ends', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/studio/schema/');
  const source = page.getByRole('textbox', { name: 'Schema or OpenAPI source', exact: true });
  await expect(source).toBeVisible();
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
  await source.fill([
    'openapi: 3.0.3',
    'info:',
    '  title: Test',
    '  version: 1.0.0',
    '  description: ' + 'x'.repeat(4500),
    'paths: {}',
    'components:',
    '  schemas:',
    '    LatestSpec:',
    '      type: string',
  ].join('\n'));
  await page.getByRole('tab', { name: 'Types', exact: true }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'TypeScript output', exact: true })).toHaveValue('export type LatestSpec = string;');
});

test('schema arrays preserve union element precedence', async ({ page }) => {
  await page.goto('/studio/schema/');
  await page.getByRole('radio', { name: 'JSON', exact: true }).check();
  await page.getByRole('textbox', { name: 'Schema or OpenAPI source', exact: true }).fill('{"type":"array","items":{"type":["string","null"]}}');
  await page.getByRole('button', { name: 'Use source as JSON Schema', exact: true }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'TypeScript output', exact: true })).toHaveValue('export type Root = (string | null)[];');
});

test('switching to a file during text debounce does not strand its digest', async ({ page }) => {
  await page.addInitScript(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...args) => {
      await new Promise(resolve => setTimeout(resolve, 600));
      return digest(...args);
    };
  });
  await page.goto('/tools/hash/');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('pending text');
  await page.getByRole('tab', { name: 'File', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: 'example.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') });
  await expect(page.getByText('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', { exact: true })).toBeVisible();
  await expect(page.getByText('All four digests are ready', { exact: true })).toBeAttached();
});
test('large capture data is reported as omitted rather than no matches', async ({ page }) => {
  await page.goto('/tools/regex/');
  await page.getByRole('textbox', { name: 'Pattern', exact: true }).fill('((((((((((((a+))))))))))))');
  await page.getByRole('textbox', { name: 'Test String', exact: true }).fill('a'.repeat(100000));
  await page.getByRole('tab', { name: 'Matches', exact: true }).click();
  await expect(page.getByText('Matches found, but their capture data exceeds the display limit. Use smaller input or fewer captures.', { exact: true })).toBeVisible();
  await expect(page.getByText('No matches.', { exact: true })).toHaveCount(0);
});

test('unmatched long named captures stay bounded and the page remains usable',async({page})=>{
  await page.goto('/tools/regex/');
  await page.getByRole('textbox',{name:'Pattern',exact:true}).fill(`(?<${'x'.repeat(9900)}>z)?.`);
  await page.getByRole('textbox',{name:'Test String',exact:true}).fill('a'.repeat(5000));
  await page.getByRole('tab',{name:'Matches',exact:true}).click();
  await expect(page.getByText(/additional matches were omitted to keep the result within display limits/)).toBeVisible({timeout:10000});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Pattern',exact:true})).toHaveValue('fox');
  await expect(page.getByText(/additional matches were omitted/)).toHaveCount(0);
});


test('blank schemas cannot generate unrestricted types', async ({ page }) => {
  await page.goto('/studio/schema/');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.getByRole('tab', { name: 'Types', exact: true }).click();
  const schema = page.getByRole('textbox', { name: 'JSON Schema', exact: true });
  for (const mode of ['TS types', 'Zod schema']) {
    await page.getByRole('radio', { name: mode, exact: true }).check();
    const output = page.getByRole('textbox', { name: mode === 'TS types' ? 'TypeScript output' : 'Zod output', exact: true });
    await schema.fill('{}');
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(output).not.toHaveValue('');
    for (const blank of ['', '   \n\t']) {
      await schema.fill(blank);
      await page.getByRole('button', { name: 'Generate', exact: true }).click();
      await expect(page.getByText('Enter a JSON Schema before generating types.', { exact: true })).toBeVisible();
      await expect(output).toHaveValue('');
      await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled();
    }
  }
});

test('boolean JSON schemas keep their meaning in generated types and validation', async ({ page }) => {
  await page.goto('/studio/schema/');
  await page.getByRole('radio', { name: 'JSON', exact: true }).check();
  await page.getByRole('textbox', { name: 'Schema or OpenAPI source', exact: true }).fill('false');
  await page.getByRole('button', { name: 'Use source as JSON Schema', exact: true }).click();
  const schema = page.getByRole('textbox', { name: 'JSON Schema', exact: true });
  for (const [input, ts, zod] of [
    ['false', 'export type Root = never;', 'export const RootSchema = z.never();'],
    ['true', 'export type Root = unknown;', 'export const RootSchema = z.unknown();'],
    ['{}', 'export type Root = any;', 'export const RootSchema = z.any();'],
    ['{"type":"array","items":false}', 'export type Root = (never)[];', 'z.array(z.never())'],
    ['{"type":"object","properties":{"blocked":false}}', '"blocked"?: never;', '"blocked": z.never().optional()'],
    ['{"$defs":{"Blocked":false},"$ref":"#/$defs/Blocked"}', 'export type Blocked = never;', 'export const BlockedSchema = z.never();'],
  ]) {
    await schema.fill(input);
    await page.getByRole('radio', { name: 'TS types', exact: true }).check();
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'TypeScript output', exact: true })).toHaveValue(new RegExp(ts.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await page.getByRole('radio', { name: 'Zod schema', exact: true }).check();
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Zod output', exact: true })).toHaveValue(new RegExp(zod.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  await page.getByRole('tab', { name: 'Validate', exact: true }).click();
  await schema.fill('false');
  await page.getByRole('textbox', { name: 'Data', exact: true }).fill('42');
  await expect(page.getByText('Invalid. Data does not conform to the schema.', { exact: true })).toBeVisible();
  await schema.fill('true');
  await expect(page.getByText('Valid. Data conforms to the schema.', { exact: true })).toBeVisible();
});
