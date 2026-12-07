import { describe, expect, test } from 'bun:test';

import {
  toBase64,
  fromBase64,
  toBase64Url,
  fromBase64Url,
  bytesToBase64,
  base64ToBytes,
  bytesToBase64url,
  base64urlToBytes,
  toHex,
  bytesToArrayBuffer,
} from './base64';

describe('toBase64 / fromBase64', () => {
  test('round-trips unicode emoji', () => {
    const text = 'hello 🎉🚀🎨';
    expect(fromBase64(toBase64(text))).toBe(text);
  });

  test('round-trips CJK characters', () => {
    const text = '你好世界 日本語 한국어';
    expect(fromBase64(toBase64(text))).toBe(text);
  });
});

describe('fromBase64', () => {
  test('throws on invalid UTF-8 bytes', () => {
    const invalid = bytesToBase64(new Uint8Array([0xff, 0xfe, 0x00]));
    expect(() => fromBase64(invalid)).toThrow();
    const overlong = bytesToBase64(new Uint8Array([0xc0, 0x80]));
    expect(() => fromBase64(overlong)).toThrow();
  });
});

describe('toBase64Url / fromBase64Url', () => {
  test('strips padding and maps +/ to -_', () => {
    expect(toBase64Url('+/8=')).toBe('-_8');
    expect(toBase64Url('+/8A')).toBe('-_8A');
    expect(toBase64Url('aGVsbG8=')).toBe('aGVsbG8');
  });

  test('restores padding and maps -_ back to +/', () => {
    expect(fromBase64Url('-_8')).toBe('+/8=');
    expect(fromBase64Url('-_8A')).toBe('+/8A');
    expect(fromBase64Url('aGVsbG8')).toBe('aGVsbG8=');
  });
});

describe('bytesToArrayBuffer', () => {
  test('respects the byteOffset of a subarray view', () => {
    const full = new Uint8Array([0, 1, 2, 3, 4]);
    const sub = full.subarray(1, 4);
    const ab = bytesToArrayBuffer(sub);
    expect(ab).toBeInstanceOf(ArrayBuffer);
    expect(ab.byteLength).toBe(3);
    expect(new Uint8Array(ab)).toEqual(new Uint8Array([1, 2, 3]));
    expect(ab).not.toBe(full.buffer);
  });
});

describe('binary encoder chunk boundaries', () => {
  for (const size of [0, 32767, 32768, 32769, 65536, 65537, 262145]) {
    test(`matches the independent encoder across ${size} bytes`, () => {
      const backing = Uint8Array.from({ length: size + 17 }, (_, i) => (i * 37 + 251) & 255);
      const bytes = backing.subarray(9, 9 + size);
      const expected = Buffer.from(bytes).toString('base64');
      expect(bytesToBase64(bytes)).toBe(expected);
      expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
      expect(base64urlToBytes(bytesToBase64url(bytes))).toEqual(bytes);
      expect(toHex(bytes)).toBe(Buffer.from(bytes).toString('hex'));
    });
  }
});
