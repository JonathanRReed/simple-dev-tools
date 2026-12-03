import { expect, test } from 'bun:test';
import { dedupeColumns, resultsToCsv, resultsToJson, sqliteLimitMessage } from '../../src/lib/sqlite-export';

test('JSON and CSV exports write 64-bit integers as exact decimal numbers', () => {
  const results = [{ columns: ['id', 'max_id', 'f'], values: [[9007199254740993n, 9223372036854775807n, 1.25]] }];
  const json = resultsToJson(results);
  expect(json).toContain('"id": 9007199254740993');
  expect(json).toContain('"max_id": 9223372036854775807');
  expect(JSON.parse(json)).toEqual([{ id: Number('9007199254740993'), max_id: Number('9223372036854775807'), f: 1.25 }]);
  expect(resultsToCsv(results)).toBe('id,max_id,f\n9007199254740993,9223372036854775807,1.25');
});

test('JSON export keeps every column when names collide', () => {
  expect(dedupeColumns(['name', 'name', 'name_2'])).toEqual(['name', 'name_3', 'name_2']);
  const json = JSON.parse(resultsToJson([{ columns: ['name', 'name', 'name_2'], values: [[1, 2, 3]] }]));
  expect(json).toEqual([{ name: 1, name_3: 2, name_2: 3 }]);
});

test('JSON export keeps a column named __proto__', () => {
  const json = resultsToJson([{ columns: ['__proto__', 'ok'], values: [[1, 2]] }]);
  const parsed = JSON.parse(json);
  expect(Object.keys(parsed[0])).toEqual(['__proto__', 'ok']);
  expect(Object.getOwnPropertyDescriptor(parsed[0], '__proto__')?.value).toBe(1);
});

test('JSON export matches JSON.stringify layout for ordinary values', () => {
  const one = [{ columns: ['a', 'b', 'c', 'd'], values: [[1, 'x"y', null, new Uint8Array([104, 105])], [2, '', null, null]] }];
  const expected = [{ a: 1, b: 'x"y', c: null, d: 'aGk=' }, { a: 2, b: '', c: null, d: null }];
  expect(resultsToJson(one)).toBe(JSON.stringify(expected, null, 2));
  const two = [...one, { columns: ['z'], values: [] }];
  expect(resultsToJson(two)).toBe(JSON.stringify([expected, []], null, 2));
});

test('limit messages name the limit that was hit', () => {
  expect(sqliteLimitMessage('rows')).toContain('10,000 row');
  expect(sqliteLimitMessage('results')).toContain('20 result set');
  expect(sqliteLimitMessage('bytes')).toContain('4 MB');
});
