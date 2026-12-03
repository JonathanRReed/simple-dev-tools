import { expect, test } from 'bun:test';
import { applyPatch, createTwoFilesPatch } from 'diff';
import { buildExactPatch } from '../../src/lib/diff-patch';

test('the patch turns A into B whatever the view toggles are', () => {
  // The old patch used the view toggles, so with ignore case on it had no hunks.
  const viewPatch = createTwoFilesPatch('original.txt', 'changed.txt', 'a\n', 'A\n', undefined, undefined, { ignoreCase: true } as never);
  expect(applyPatch('a\n', viewPatch as unknown as string)).toBe('a\n');
  const pairs = [['a\n', 'A\n'], ['one\r\ntwo\r\n', 'one\ntwo\n'], ['x  y\n', 'x y\n'], ['same\n', 'same\n'], ['', 'new\n'], ['end', 'end\n']];
  for (const [a, b] of pairs) {
    const patch = buildExactPatch(a, b)!;
    expect(applyPatch(a, patch)).toBe(b);
  }
});
