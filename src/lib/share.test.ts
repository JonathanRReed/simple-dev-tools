import { describe, expect, test } from 'bun:test';

import { encodeShareState, decodeShareState } from './share';

describe('encodeShareState / decodeShareState', () => {
  test('round-trips small params with version-0 raw prefix', async () => {
    const params = { foo: 'bar', baz: 'qux' };
    const encoded = await encodeShareState(params);
    expect(encoded.startsWith('0:')).toBe(true);
    const decoded = await decodeShareState(encoded);
    expect(decoded).toEqual(params);
  });

  test('preserves URLSearchParams semantics', async () => {
    const params = { q: 'hello world', special: 'a&b=c' };
    const encoded = await encodeShareState(params);
    expect(encoded.startsWith('0:')).toBe(true);
    const decoded = await decodeShareState(encoded);
    expect(decoded).toEqual(params);
  });

  test('compresses large params with version-1 prefix and round-trips', async () => {
    const params = { data: 'x'.repeat(500) };
    const encoded = await encodeShareState(params);
    expect(encoded.startsWith('1:')).toBe(true);
    const decoded = await decodeShareState(encoded);
    expect(decoded).toEqual(params);
  });

  test('round-trips unicode values', async () => {
    const params = { text: 'hello 中文 🎉' };
    const encoded = await encodeShareState(params);
    const decoded = await decodeShareState(encoded);
    expect(decoded).toEqual(params);
  });

  test('round-trips empty-string values', async () => {
    const params = { empty: '', other: 'value' };
    const encoded = await encodeShareState(params);
    const decoded = await decodeShareState(encoded);
    expect(decoded).toEqual(params);
  });

  test('returns null for garbage input', async () => {
    expect(await decodeShareState('garbage')).toBeNull();
    expect(await decodeShareState('')).toBeNull();
    expect(await decodeShareState('0:')).toBeNull();
  });

  test('returns null for wrong version prefixes', async () => {
    expect(await decodeShareState('2:abc')).toBeNull();
    expect(await decodeShareState('9:abc')).toBeNull();
  });

  test('returns null for truncated or invalid compressed data', async () => {
    expect(await decodeShareState('1:')).toBeNull();
    expect(await decodeShareState('1:ab')).toBeNull();
    expect(await decodeShareState('1:!!')).toBeNull();
    expect(await decodeShareState('1:bm90LWdvb2Q')).toBeNull();
  });
});

describe("handoff between pages", () => {
  // The handoff uses sessionStorage and location, which bun's test runtime
  // does not provide, so a minimal window is installed for these cases.
  function withWindow(pathname: string, run: () => void) {
    const store = new Map<string, string>();
    const original = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      location: { pathname, hash: "" },
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    };
    try {
      run();
    } finally {
      (globalThis as { window?: unknown }).window = original;
    }
    return store;
  }

  test("content reaches the addressed tool without touching the URL", async () => {
    const { handoffUrl } = await import("./handoff");
    const { readShareParams } = await import("./share");
    const store = withWindow("/tools/json/", () => {
      expect(handoffUrl("/tools/json/", { src: '{"a":1}', sf: "json" })).toBe("/tools/json/");
      expect(readShareParams()).toEqual({ src: '{"a":1}', sf: "json" });
    });
    // Consumed on first read: nothing is left behind in storage.
    expect(store.size).toBe(0);
  });

  test("a handoff addressed to another route is discarded, not delivered", async () => {
    const { stashHandoff, readHandoff } = await import("./handoff");
    const store = withWindow("/tools/regex/", () => {
      stashHandoff("/tools/hash/", { text: "secret" });
      expect(readHandoff()).toBeNull();
    });
    expect(store.size).toBe(0);
  });

  test("a share link in the hash wins over a pending handoff", async () => {
    const { stashHandoff } = await import("./handoff");
    const { encodeShareState, readShareParams } = await import("./share");
    withWindow("/tools/json/", () => {
      stashHandoff("/tools/json/", { src: "from handoff" });
      (window as unknown as { location: { hash: string } }).location.hash =
        `#s=${encodeShareState({ src: "from link" })}`;
      expect(readShareParams()).toEqual({ src: "from link" });
    });
  });
});

test("without sessionStorage the handoff never falls back to a URL", async () => {
  const { handoffUrl, readHandoff } = await import("./handoff");
  const original = (globalThis as { window?: unknown }).window;
  const win = {
    location: { pathname: "/", hash: "" },
    get sessionStorage(): never {
      throw new Error("blocked");
    },
  };
  (globalThis as { window?: unknown }).window = win;
  try {
    expect(handoffUrl("/tools/color/", { c: "#e1bb62" })).toBe("/tools/color/");
    // It waits in memory for a client-side navigation instead.
    win.location.pathname = "/tools/color/";
    expect(readHandoff()).toEqual({ c: "#e1bb62" });
    expect(handoffUrl("/tools/json/", { src: "x".repeat(5000) })).toBe("/tools/json/");
    win.location.pathname = "/tools/json/";
    expect(readHandoff()).toEqual({ src: "x".repeat(5000) });
  } finally {
    (globalThis as { window?: unknown }).window = original;
  }
});

test('a lone UTF-16 surrogate survives a share link round trip', () => {
  for (const text of ['a\ud800b', 'x\udc00', '\ud83d']) {
    expect(decodeShareState(encodeShareState({ t: text }))).toEqual({ t: text });
  }
  // Long enough to be compressed, too.
  const long = `${'y'.repeat(600)}\ud800`;
  expect(decodeShareState(encodeShareState({ t: long }))).toEqual({ t: long });
});
