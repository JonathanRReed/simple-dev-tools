import { describe, expect, test } from 'bun:test';

import { decodeShareState, encodeShareState, ShareUrlTooLargeError } from '../../src/lib/share';

// The reader refuses compressed state whose JSON is over 2,000,000 characters.
const READER_LIMIT = 2_000_000;
const jsonLength = (params: Record<string, string>) => JSON.stringify(params).length;

describe('share writer and reader agree on size', () => {
  test('state at the reader limit round trips', () => {
    const params = { src: 'x'.repeat(READER_LIMIT - 10) };
    expect(jsonLength(params)).toBe(READER_LIMIT);
    const encoded = encodeShareState(params);
    expect(decodeShareState(encoded)).toEqual(params);
  });

  test('state one character over the reader limit is refused with the oversize error', () => {
    const params = { src: 'x'.repeat(READER_LIMIT - 9) };
    expect(jsonLength(params)).toBe(READER_LIMIT + 1);
    expect(() => encodeShareState(params)).toThrow(ShareUrlTooLargeError);
  });

  test('a long value is kept whole, never dropped', () => {
    const params = { tab: 'base64', b: 'x'.repeat(2_001), bm: 'encode' };
    expect(decodeShareState(encodeShareState(params))).toEqual(params);
  });
});
