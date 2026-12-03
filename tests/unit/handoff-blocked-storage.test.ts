import { afterEach, expect, test } from 'bun:test';

import { canStashHandoff, handoffIsInMemory, handoffUrl, readHandoff } from '../../src/lib/handoff';

type FakeWindow = { location: { pathname: string; hash: string } };

/** A window whose sessionStorage throws on every use, like a browser blocking site data. */
function blockedWindow(pathname: string): FakeWindow {
  const win = {
    location: { pathname, hash: '' },
    get sessionStorage(): never {
      throw new Error('blocked');
    },
  };
  (globalThis as { window?: unknown }).window = win;
  return win;
}

/** sessionStorage exists, but setItem throws (Safari private mode used to do this). */
function fullStorageWindow(pathname: string): FakeWindow {
  const win = {
    location: { pathname, hash: '' },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    },
  };
  (globalThis as { window?: unknown }).window = win;
  return win;
}

afterEach(() => {
  // Drain anything a test left in memory, then drop the fake window.
  const win = (globalThis as { window?: FakeWindow }).window;
  if (win) for (const path of ['/tools/color/', '/tools/json/', '/studio/security/']) {
    win.location.pathname = path;
    readHandoff();
  }
  delete (globalThis as { window?: unknown }).window;
});

test('blocked storage never puts the pasted text in the URL', () => {
  blockedWindow('/');
  const url = handoffUrl('/studio/security/', { jwt: 'eyJ.secret.token' });
  expect(url).toBe('/studio/security/');
  expect(url).not.toContain('#');
  expect(url).not.toContain('secret');
  // Large text gets the same treatment: the bare route.
  expect(handoffUrl('/tools/json/', { src: 'x'.repeat(5000) })).toBe('/tools/json/');
});

test('when setItem throws, the text waits in memory instead and is read once', () => {
  const win = fullStorageWindow('/');
  expect(canStashHandoff()).toBe(false);
  expect(handoffUrl('/tools/color/', { c: '#e1bb62' })).toBe('/tools/color/');
  expect(handoffIsInMemory()).toBe(true);

  win.location.pathname = '/tools/color/';
  expect(readHandoff()).toEqual({ c: '#e1bb62' });
  expect(handoffIsInMemory()).toBe(false);
});

test('the in-memory handoff is cleared after it is read', async () => {
  const win = blockedWindow('/');
  handoffUrl('/studio/security/', { jwt: 'first' });
  win.location.pathname = '/studio/security/';
  expect(readHandoff()).toEqual({ jwt: 'first' });
  expect(handoffIsInMemory()).toBe(false);
  // Repeat reads in the same mount agree for a moment (Strict Mode), then it is gone.
  expect(readHandoff()).toEqual({ jwt: 'first' });
  const realNow = Date.now;
  Date.now = () => realNow() + 10_000;
  try {
    expect(readHandoff()).toBeNull();
  } finally {
    Date.now = realNow;
  }
});

test('a newer handoff replaces an older one that was never read', () => {
  const win = blockedWindow('/');
  handoffUrl('/studio/security/', { jwt: 'old' });
  handoffUrl('/studio/security/', { jwt: 'new' });
  win.location.pathname = '/studio/security/';
  expect(readHandoff()).toEqual({ jwt: 'new' });
});

test('an in-memory handoff addressed to another page is discarded, not delivered', () => {
  const win = blockedWindow('/');
  handoffUrl('/studio/security/', { jwt: 'token' });
  win.location.pathname = '/tools/json/';
  expect(readHandoff()).toBeNull();
  win.location.pathname = '/studio/security/';
  expect(readHandoff()).toBeNull();
});

test('a stale in-memory handoff is not delivered', () => {
  const win = blockedWindow('/');
  handoffUrl('/tools/color/', { c: '#000' });
  const realNow = Date.now;
  Date.now = () => realNow() + 120_000;
  try {
    win.location.pathname = '/tools/color/';
    expect(readHandoff()).toBeNull();
  } finally {
    Date.now = realNow;
  }
});

test('with working storage the handoff uses it, and nothing waits in memory', () => {
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    location: { pathname: '/', hash: '' },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  };
  expect(canStashHandoff()).toBe(true);
  expect(handoffUrl('/tools/json/', { src: '{}' })).toBe('/tools/json/');
  expect(handoffIsInMemory()).toBe(false);
  expect(store.size).toBe(1);
});
