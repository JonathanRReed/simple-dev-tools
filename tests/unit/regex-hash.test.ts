import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { regexLiteral } from '../../src/lib/regex-literal';
import { expectedDigest } from '../../src/lib/expected-digest';

test('Copy regex gives a literal that evaluates to the same regex', () => {
  for (const [pattern, flags] of [['a\\/b', ''], ['a/b', 'g'], ['[/]x', 'i'], ['\\d+', 'gu'], ['', '']]) {
    const literal = regexLiteral(pattern, flags);
    const evaluated = vm.runInNewContext(literal) as RegExp;
    const reference = new RegExp(pattern, flags);
    expect(evaluated.source).toBe(reference.source);
    expect(evaluated.flags).toBe(reference.flags);
  }
  expect(regexLiteral('a\\/b', '')).toBe('/a\\/b/');
  expect(vm.runInNewContext(regexLiteral('a\\/b', '')).test('a/b')).toBe(true);
});

test('the expected-digest field accepts a sha256sum line', () => {
  const hex = createHash('sha256').update('hello').digest('hex');
  expect(expectedDigest(`${hex}  10mb.bin`)).toBe(hex);
  expect(expectedDigest(`${hex.toUpperCase()} *10mb.bin\n`)).toBe(hex);
  expect(expectedDigest(`SHA256 (10mb.bin) = ${hex}`)).toBe(hex);
  // Bare digests keep working, including spaced groups.
  expect(expectedDigest(` ${hex.toUpperCase()} `)).toBe(hex);
  expect(expectedDigest(hex.match(/.{8}/g)!.join(' '))).toBe(hex);
  expect(expectedDigest('')).toBe('');
});
