import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { Glob } from 'bun';

import { withSocial } from '../../src/lib/social';

test('a page shares under its own title and description, keeping the site card image', () => {
  const meta = withSocial({ title: 'Regex Lab', description: 'Test patterns.', alternates: { canonical: '/tools/regex/' } });
  expect(meta.openGraph).toMatchObject({ title: 'Regex Lab | Simple Dev Tools', description: 'Test patterns.', url: '/tools/regex/', siteName: 'Simple Dev Tools' });
  expect(JSON.stringify(meta.openGraph)).toContain('/og-image.png');
  expect(meta.twitter).toMatchObject({ title: 'Regex Lab | Simple Dev Tools', description: 'Test patterns.', card: 'summary_large_image' });
});

test('every indexable page sets its own social title', () => {
  const root = new URL('../../src/app/', import.meta.url).pathname;
  const pages = [...new Glob('**/page.tsx').scanSync(root)].filter((path) => path !== 'page.tsx' && !path.startsWith('offline/'));
  expect(pages.length).toBeGreaterThan(15);
  for (const path of pages) {
    expect(readFileSync(root + path, 'utf8')).toContain('export const metadata: Metadata = withSocial(');
  }
});
