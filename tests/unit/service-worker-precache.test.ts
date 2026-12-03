import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

// Precaching Home's HTML without the chunks it loads meant a visitor who never
// opened Home online got the error page offline instead of Home or /offline/.
test('install does not precache Home, whose scripts it cannot precache', async () => {
  const listeners: Record<string, (event: unknown) => void> = {};
  const fetched: string[] = [];
  const context = {
    self: { location: { origin: 'https://example.com' }, skipWaiting: () => {}, addEventListener: (name: string, callback: (event: unknown) => void) => { listeners[name] = callback; } },
    fetch: async (url: string) => { fetched.push(url); return new Response('ok'); },
    caches: { open: async () => ({ put: async () => {} }), match: async () => undefined, keys: async () => [] },
    Request, Response, URL,
  };
  runInNewContext(script, context);
  let work: Promise<unknown> = Promise.resolve();
  listeners.install({ waitUntil: (promise: Promise<unknown>) => { work = promise; } });
  await work;
  expect(fetched).toContain('/offline/');
  expect(fetched).not.toContain('/');
});

test('the cache name changes so a Home page precached by an older worker is dropped', () => {
  expect(script).not.toContain("const CACHE_NAME = 'sdt-v5'");
});
