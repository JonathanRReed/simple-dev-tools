import YAML from "yaml";
import { assertAcyclic } from "./acyclic";
import { parseCsvWithReport, toCsv } from "./csv";
import { parseJsonWithoutUnsafeIntegers } from "./json-precision";
import { parseYamlWithoutUnsafeIntegers } from "./yaml-precision";

export type WorkbenchFormat = "json" | "yaml" | "csv";

/** Message for a RangeError from deep recursion, in place of "Maximum call stack size exceeded". */
function tooDeep(verb: string): Error {
  return new Error(`Nested too deeply to ${verb}. The browser runs out of stack before it gets to the bottom, so flatten it a little and try again.`);
}

/** Run a step that may recurse through the whole document, translating stack overflows. */
export function guardDepth<T>(verb: string, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof RangeError) throw tooDeep(verb);
    throw error;
  }
}

/** JSON has no set or ordered-map type; converting either would quietly drop its entries. */
function assertPlainTree(value: unknown): void {
  const pending: unknown[] = [value];
  const seen = new WeakSet<object>();
  while (pending.length) {
    const item = pending.pop();
    if (item === null || typeof item !== "object" || seen.has(item)) continue;
    seen.add(item);
    if (item instanceof Set) throw new Error("JSON has no set type, so this !!set would come out empty. Write it as a list to convert it.");
    if (item instanceof Map) throw new Error("JSON has no ordered map type, so this !!omap would come out empty. Write it as a mapping or a list to convert it.");
    for (const child of Object.values(item)) pending.push(child);
  }
}

/** Parse the Workbench source. A leading byte-order mark is ignored, as file import already does. */
export function parseWorkbenchSource(text: string, format: WorkbenchFormat): { value: unknown; warnings: string[] } {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return guardDepth("read", () => {
    if (format === "json") return { value: parseJsonWithoutUnsafeIntegers(source), warnings: [] };
    if (format === "yaml") {
      const value = parseYamlWithoutUnsafeIntegers(source);
      assertAcyclic(value);
      assertPlainTree(value);
      return { value, warnings: [] };
    }
    const { rows, warnings } = parseCsvWithReport(source);
    return { value: rows, warnings };
  });
}

export function serializeWorkbench(value: unknown, format: WorkbenchFormat, verb = "convert"): string {
  return guardDepth(verb, () => {
    if (format === "json") return JSON.stringify(value, null, 2);
    if (format === "yaml") return YAML.stringify(value);
    return toCsv(value);
  });
}

/** Recursively sort object keys (arrays keep order, elements recursed). Keys are set as own
 *  data properties, so a `__proto__` key and its subtree are kept. */
export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      Object.defineProperty(sorted, key, {
        value: sortKeysDeep((value as Record<string, unknown>)[key]),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return sorted;
  }
  return value;
}
