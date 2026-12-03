import { beforeEach, expect, test } from 'bun:test';

function fakeWindow(pathname: string) {
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    location: { pathname, hash: '' },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    },
  };
  return (globalThis as unknown as { window: { location: { pathname: string } } }).window;
}

// Test files share one copy of the handoff module, so a handoff read by an earlier file can still be
// remembered here. Reading from a route nobody hands off to forgets it.
beforeEach(async () => {
  const { readHandoff } = await import('../../src/lib/handoff');
  fakeWindow('/no-such-route/');
  readHandoff();
  delete (globalThis as { window?: unknown }).window;
});

// The tool page moves focus only when it opened from a handoff, never on plain navigation.
test('a page knows it opened from a handoff, and plain navigation does not count', async () => {
  const { stashHandoff, readHandoff, handoffArrivedAt } = await import('../../src/lib/handoff');
  const win = fakeWindow('/tools/json/');
  expect(handoffArrivedAt()).toBeNull();
  expect(stashHandoff('/tools/json/', { src: '{"a":1}' })).toBe(true);
  expect(readHandoff()).toEqual({ src: '{"a":1}' });
  expect(handoffArrivedAt()).toEqual(expect.any(Number));
  win.location.pathname = '/tools/markdown/';
  expect(handoffArrivedAt()).toBeNull();
});
