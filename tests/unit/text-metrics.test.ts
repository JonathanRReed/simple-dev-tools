import { describe, expect, test } from "bun:test";

import { countCodePointsAndUtf8Bytes, countWords, utf8ByteLength } from "@/lib/text-metrics";

const te = new TextEncoder();

describe("text-metrics", () => {
  const samples = [
    "",
    "hello world",
    "  leading and\ttrailing\n\nlines  ",
    "Hello 🌎 中文 café",
    "line1\u00A0line2\u2003line3",
    "lone high \uD800 and low \uDC00 surrogates",
    "a".repeat(1024),
  ];

  test("utf8ByteLength matches TextEncoder across ASCII, Unicode, emoji, and lone surrogates", () => {
    for (const s of samples) {
      expect(utf8ByteLength(s)).toBe(te.encode(s).length);
    }
  });

  test("countCodePointsAndUtf8Bytes matches Array.from and TextEncoder", () => {
    for (const s of samples) {
      const { chars, bytes } = countCodePointsAndUtf8Bytes(s);
      expect(chars).toBe(Array.from(s).length);
      expect(bytes).toBe(te.encode(s).length);
    }
  });

  test("countWords matches trim().split(/\\s+/)", () => {
    for (const s of samples) {
      const expected = s.trim() === "" ? 0 : s.trim().split(/\s+/).length;
      expect(countWords(s)).toBe(expected);
    }
  });
});
