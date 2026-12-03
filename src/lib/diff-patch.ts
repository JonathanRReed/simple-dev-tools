import { createTwoFilesPatch } from "diff";

/**
 * Unified patch from A to B. The view's ignore-case and ignore-whitespace toggles do
 * not apply here: a patch has to turn A into B exactly. Undefined when the diff
 * exceeds its processing limit.
 */
export function buildExactPatch(a: string, b: string): string | undefined {
  return createTwoFilesPatch("original.txt", "changed.txt", a, b, undefined, undefined, { timeout: 150, maxEditLength: 4000 });
}
