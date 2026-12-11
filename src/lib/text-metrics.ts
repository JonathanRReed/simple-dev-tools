/**
 * Zero-allocation text measurement helpers for large editor inputs.
 *
 * Replaces per-keystroke `new TextEncoder().encode(text).length`,
 * `Array.from(text).length`, and `text.trim().split(/\s+/).length` calls that
 * allocated large intermediate arrays and Uint8Arrays on every character typed.
 */

/** Exact UTF-8 byte length of `text`, matching `new TextEncoder().encode(text).length`. */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        // Lone surrogate becomes U+FFFD (3 bytes) in UTF-8.
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Exact Unicode code point count and UTF-8 byte length in one pass, matching
 * `Array.from(text).length` and `new TextEncoder().encode(text).length`.
 */
export function countCodePointsAndUtf8Bytes(text: string): { chars: number; bytes: number } {
  let chars = 0;
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    chars += 1;
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return { chars, bytes };
}

const UNICODE_WS = /\s/;

function isSpaceAt(text: string, i: number): boolean {
  const code = text.charCodeAt(i);
  if (code <= 0x20) {
    return code === 0x20 || (code >= 0x09 && code <= 0x0d);
  }
  return code >= 0xa0 && UNICODE_WS.test(text[i]);
}

/** Exact whitespace-delimited word count, matching `text.trim().split(/\s+/).length`. */
export function countWords(text: string): number {
  let words = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const space = isSpaceAt(text, i);
    if (space) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      words += 1;
    }
  }
  return words;
}
