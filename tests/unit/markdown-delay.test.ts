import { expect, test } from 'bun:test';
import { markdownRenderDelay } from '../../src/lib/markdown-delay';

test('the Markdown preview waits longer as the document grows', () => {
  expect(markdownRenderDelay(0)).toBe(200);
  expect(markdownRenderDelay(10 * 1024)).toBe(210);
  // A 1 MB document took about 1.2 s to render; typing faster than that no longer renders per key.
  expect(markdownRenderDelay(1024 * 1024)).toBeGreaterThanOrEqual(1200);
  expect(markdownRenderDelay(50 * 1024 * 1024)).toBe(2000);
});
