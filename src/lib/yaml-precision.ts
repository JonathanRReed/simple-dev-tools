import { isAlias, isCollection, isMap, isPair, isScalar, Pair, parseDocument, YAMLMap, type Document, type Scalar } from 'yaml';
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
  assertDistinctKeys(doc, text);
  return doc.toJS();
}

type Ranged = { range?: [number, number, number] | null };

/** The string yaml's conversion makes of a list or mapping used as a key ("[ a, b ]"). */
function collectionKeyName(doc: Document, key: unknown): string {
  const probe = new YAMLMap(doc.schema);
  probe.items.push(new Pair(key, null));
  return Object.keys(probe.toJS(doc) as Record<string, unknown>)[0] ?? '';
}

/** A list or mapping key as the visitor wrote it, on one line. */
function writtenKey(node: Ranged, text: string): string {
  const flat = node.range ? text.slice(node.range[0], node.range[1]).replace(/\s+/g, ' ').trim() : '';
  return flat.length > 40 ? `${flat.slice(0, 39)}…` : flat;
}

/**
 * Refuse mappings whose keys differ in YAML but become the same string (true and "true").
 * A list or mapping used as a key becomes a string too ([a, b] becomes "[ a, b ]").
 */
function assertDistinctKeys(doc: Document, text: string): void {
  const pending: unknown[] = [doc.contents];
  while (pending.length) {
    const node = pending.pop();
    if (isPair(node)) pending.push(node.key, node.value);
    else if (isCollection(node)) {
      const seen = new Map<string, string>();
      for (const item of node.items) {
        pending.push(item);
        if (!isMap(node) || !isPair(item)) continue;
        const key = isAlias(item.key) ? item.key.resolve(doc) : item.key;
        let name: string;
        let shown: string;
        if (isScalar(key)) {
          name = convertedKey(key as Scalar);
          shown = shownKey(key as Scalar);
        } else if (isCollection(key)) {
          name = collectionKeyName(doc, key);
          shown = writtenKey(item.key as Ranged, text);
        } else continue;
        const earlier = seen.get(name);
        if (earlier !== undefined) {
          throw new Error(`The keys ${earlier} and ${shown} both become "${name}" after conversion, so one would be lost. Rename one of them.`);
        }
        seen.set(name, shown);
      }
    }
  }
}
