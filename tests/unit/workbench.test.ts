import { expect, test } from 'bun:test';
import { parseWorkbenchSource, serializeWorkbench, sortKeysDeep, guardDepth } from '../../src/lib/workbench';

const parse = (text: string, format: 'json' | 'yaml' | 'csv') => parseWorkbenchSource(text, format).value;

test('Sort keys keeps a __proto__ key and its subtree', () => {
  const source = '{"__proto__":{"x":1},"k":2,"a":{"__proto__":7,"normal":0}}';
  const sorted = sortKeysDeep(JSON.parse(source));
  expect(JSON.stringify(sorted)).toBe('{"__proto__":{"x":1},"a":{"__proto__":7,"normal":0},"k":2}');
  expect(Object.getPrototypeOf(sorted)).toBe(Object.prototype);
});

test('JSON and YAML refuse decimals that conversion would round', () => {
  for (const [text, format] of [
    ['{"v":0.1234567890123456789012345}', 'json'],
    ['{"v":1e-400}', 'json'],
    ['v: 0.1234567890123456789012345', 'yaml'],
    ['v: 1e-400', 'yaml'],
  ] as const) {
    expect(() => parse(text, format)).toThrow("number JavaScript can't hold exactly");
  }
  // Exact decimals still convert, matching native JSON.
  const ordinary = '{"a":0.1,"b":1.5e-7,"c":12.25,"d":-2.5,"e":2.5E-5,"f":123456789012345.6}';
  expect(serializeWorkbench(parse(ordinary, 'json'), 'json')).toBe(JSON.stringify(JSON.parse(ordinary), null, 2));
});

test('YAML refuses sets and keys that collide after conversion', () => {
  expect(() => parse('v: !!set { a: null, b: null }', 'yaml')).toThrow('JSON has no set type');
  expect(() => parse('%YAML 1.1\n---\nv: !!omap [ {a: 1}, {b: 2} ]', 'yaml')).toThrow('ordered map');
  expect(() => parse('true: bool\n"true": string', 'yaml')).toThrow('The keys true and "true" both become "true"');
  expect(() => parse('? null\n: 1\n"": 2', 'yaml')).toThrow('both become ""');
  expect(parse('a: 1\nb: [x, y]\n"1": one\n2: two', 'yaml')).toEqual({ a: 1, b: ['x', 'y'], '1': 'one', '2': 'two' });
});

test('a leading byte-order mark is ignored for pasted JSON, YAML and CSV', () => {
  expect(parse('﻿{"a":1}', 'json')).toEqual({ a: 1 });
  expect(parse('﻿name,age\nAda,36', 'csv')).toEqual([{ name: 'Ada', age: 36 }]);
  expect(parse('﻿a: 1', 'yaml')).toEqual({ a: 1 });
});

test('CSV warnings come through the Workbench parser', () => {
  expect(parseWorkbenchSource('a,b\n1,2,3', 'csv').warnings[0]).toContain('Row 2 has 3 fields');
});

test('deep nesting reports "nested too deeply" instead of a stack overflow', () => {
  let deep: unknown = 0;
  for (let i = 0; i < 200000; i++) deep = [deep];
  expect(() => serializeWorkbench(deep, 'json', 'format')).toThrow('Nested too deeply to format.');
  expect(() => serializeWorkbench(deep, 'yaml')).toThrow('Nested too deeply to convert.');
  expect(() => guardDepth('sort', () => sortKeysDeep(deep))).toThrow('Nested too deeply to sort.');
});
