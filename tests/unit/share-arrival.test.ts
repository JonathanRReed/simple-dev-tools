import { afterEach, expect, test } from 'bun:test';

import { encodeShareState, readShareParams } from '../../src/lib/share';

type Entry = { key: string };
type FakeWindow = {
  location: { pathname: string; hash: string };
  sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  navigation?: { currentEntry: Entry };
  performance?: { getEntriesByType: (type: string) => Array<{ type: string }> };
};

/** One browser tab: sessionStorage outlives a reload, the module's memory does not matter here. */
function tab() {
  const store = new Map<string, string>();
  return {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  };
}

function open(session: ReturnType<typeof tab>, pathname: string, hash: string, extra: Partial<FakeWindow> = {}) {
  const win: FakeWindow = { location: { pathname, hash }, sessionStorage: session.sessionStorage, ...extra };
  (globalThis as { window?: unknown }).window = win;
  return win;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

let n = 0;
/** A link nobody in this test run has opened yet (the module remembers what it read). */
const freshLink = (text: string) => `#s=${encodeShareState({ md: `${text} ${n++}` })}`;

test('reloading a page opened from a share link does not load the link again', () => {
  const session = tab();
  const link = freshLink('B');
  const entry = { key: 'entry-1' };
  open(session, '/tools/markdown/', link, { navigation: { currentEntry: entry } });
  expect(readShareParams({ oncePerArrival: true })?.md).toStartWith('B');
  // Reload: same history entry, same tab.
  open(session, '/tools/markdown/', link, { navigation: { currentEntry: entry } });
  expect(readShareParams({ oncePerArrival: true })).toBeNull();
});

test('opening the same link again is a new arrival and loads it', () => {
  const session = tab();
  const link = freshLink('B');
  open(session, '/tools/markdown/', link, { navigation: { currentEntry: { key: 'first' } } });
  expect(readShareParams({ oncePerArrival: true })).not.toBeNull();
  open(session, '/tools/markdown/', link, { navigation: { currentEntry: { key: 'second' } } });
  expect(readShareParams({ oncePerArrival: true })?.md).toStartWith('B');
});

test('without the Navigation API a reload is told apart by the navigation type', () => {
  const session = tab();
  const link = freshLink('B');
  const loaded = (type: string) => ({ getEntriesByType: () => [{ type }] });
  open(session, '/tools/json/', link, { performance: loaded('navigate') });
  expect(readShareParams({ oncePerArrival: true })).not.toBeNull();
  open(session, '/tools/json/', link, { performance: loaded('reload') });
  expect(readShareParams({ oncePerArrival: true })).toBeNull();
  open(session, '/tools/json/', link, { performance: loaded('back_forward') });
  expect(readShareParams({ oncePerArrival: true })).toBeNull();
});

test('a link is read once per arrival even when storage is blocked', () => {
  const link = freshLink('B');
  const win = {
    location: { pathname: '/tools/markdown/', hash: link },
    get sessionStorage(): never {
      throw new Error('blocked');
    },
  };
  (globalThis as { window?: unknown }).window = win;
  expect(readShareParams({ oncePerArrival: true })).not.toBeNull();
  expect(readShareParams({ oncePerArrival: true })).toBeNull();
});

// Regex Lab, Diff, API Snippet, Encoders and Schema keep nothing between loads, so the link is their only copy.
test('a tool that saves nothing reads its share link again after a reload', () => {
  const session = tab();
  const link = freshLink('B');
  const entry = { key: 'entry-regex' };
  open(session, '/tools/regex/', link, { navigation: { currentEntry: entry } });
  expect(readShareParams()?.md).toStartWith('B');
  open(session, '/tools/regex/', link, { navigation: { currentEntry: entry } });
  expect(readShareParams()?.md).toStartWith('B');
});
