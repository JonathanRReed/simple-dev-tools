import { expect, test } from 'bun:test';
import { assertAcyclic } from '../../src/lib/acyclic';

test('rejects cycles through ordinary array elements', () => {
  const value: unknown[] = [];
  value.push(value);
  expect(() => assertAcyclic(value)).toThrow('Circular YAML aliases');
});

test('accepts shared array and object aliases without re-reading their children', () => {
  let reads = 0;
  const shared = { get name() { reads++; return 'Ada'; } };
  const array = [shared, shared];
  const value = { first: array, second: array, third: shared };
  expect(() => assertAcyclic(value)).not.toThrow();
  expect(reads).toBe(1);
});

test('rejects a back edge through mixed arrays and objects', () => {
  const value: { children: unknown[] } = { children: [] };
  value.children.push({ parent: value });
  expect(() => assertAcyclic(value)).toThrow('Circular YAML aliases');
});
