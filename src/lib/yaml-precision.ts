import { isCollection, isMap, isPair, isScalar, parseDocument, type Scalar } from 'yaml';
import { yamlNumberToJson } from './exact-number';
import { assertExactDecimal, assertSafeJsonNumber } from './json-precision';

/** The JS key a scalar mapping key becomes after conversion (same rule as yaml's toJS). */
function convertedKey(key: Scalar): string {
  return key.value === null || key.value === undefined ? '' : String(key.value);
}

function shownKey(key: Scalar): string {
  return typeof key.value === 'string' ? JSON.stringify(key.value) : String(key.value);
}

/**
 * Parse YAML and reject numbers that conversion would round. The check runs on
 * the document's scalar nodes, so it also covers mapping keys and the entries of
 * tagged collections such as !!set and !!omap, which become strings, Sets, or Maps
 * after conversion and so escape a check on the converted value.
 */
export function parseYamlWithoutUnsafeIntegers(text: string): unknown {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) throw doc.errors[0];
  const pending: unknown[] = [doc.contents];
  while (pending.length) {
    const node = pending.pop();
    if (isScalar(node)) {
      assertSafeJsonNumber(node.value);
      if (typeof node.value === 'number') {
        const json = yamlNumberToJson(node.source ?? String(node.value), node.value);
        if (json !== null) assertExactDecimal(json);
      }
    }
    else if (isPair(node)) pending.push(node.key, node.value);
    else if (isCollection(node)) for (const item of node.items) pending.push(item);
  }
  assertDistinctKeys(doc.contents);
  return doc.toJS();
}

/** Refuse mappings whose keys differ in YAML but become the same string (true and "true"). */
function assertDistinctKeys(root: unknown): void {
  const pending: unknown[] = [root];
  while (pending.length) {
    const node = pending.pop();
    if (isPair(node)) pending.push(node.key, node.value);
    else if (isCollection(node)) {
      const seen = new Map<string, Scalar>();
      for (const item of node.items) {
        pending.push(item);
        if (!isMap(node) || !isPair(item) || !isScalar(item.key)) continue;
        const name = convertedKey(item.key);
        const earlier = seen.get(name);
        if (earlier) {
          throw new Error(`The keys ${shownKey(earlier)} and ${shownKey(item.key)} both become "${name}" after conversion, so one would be lost. Rename one of them.`);
        }
        seen.set(name, item.key);
      }
    }
  }
}
