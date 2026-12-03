import { expect, test } from 'bun:test';
import { parseCsv, parseCsvWithReport } from '../../src/lib/csv';

test('CSV keeps long identifiers and long decimals exactly, as text', () => {
  const { rows, warnings } = parseCsvWithReport('v\n9007199254740993\n0.1234567890123456789012345\n12.5\n9007199254740991');
  expect(rows).toEqual([{ v: '9007199254740993' }, { v: '0.1234567890123456789012345' }, { v: 12.5 }, { v: 9007199254740991 }]);
  expect(JSON.stringify(rows)).toContain('"9007199254740993"');
  expect(warnings).toEqual(['Kept 2 numbers as text because JavaScript would round them. The first is 9007199254740993 on row 2.']);
});

test('CSV keeps a quoted empty record', () => {
  expect(parseCsv('x\n""')).toEqual([{ x: '' }]);
  expect(parseCsv('x\r\n""\r\n')).toEqual([{ x: '' }]);
  // An empty line is still skipped.
  expect(parseCsv('x\n1\n\n2')).toEqual([{ x: 1 }, { x: 2 }]);
});

test('CSV keeps extra cells and reports the first ragged row', () => {
  const { rows, warnings } = parseCsvWithReport('a,b\n1,2,3\n4\n');
  expect(rows).toEqual([{ a: 1, b: 2, column_3: 3 }, { a: 4, b: '' }]);
  expect(warnings).toEqual(['Row 2 has 3 fields but the header has 2. Extra fields are kept as column_N and missing ones are left empty. Rows count from the header as row 1.']);
});

test('CSV keeps every column when header names repeat or collide with generated names', () => {
  const dup = parseCsvWithReport('name,name\r\nAda,Grace');
  expect(dup.rows).toEqual([{ name: 'Ada', name_2: 'Grace' }]);
  expect(dup.warnings[0]).toContain('The header repeats "name"');
  expect(parseCsv(',column_1\nx,y')).toEqual([{ column_1_2: 'x', column_1: 'y' }]);
});

test('CSV keeps a column named __proto__ as an own key', () => {
  const [row] = parseCsv('__proto__,ok\n7,1');
  expect(Object.keys(row)).toEqual(['__proto__', 'ok']);
  expect(JSON.stringify(row)).toBe('{"__proto__":7,"ok":1}');
});

test('CSV refuses an unterminated quoted field and says where it opened', () => {
  expect(() => parseCsv('a,b\r\n1,"2')).toThrow('The quote that opens on line 2 never closes.');
  expect(() => parseCsv('a\n"x\ny\nz')).toThrow('line 2');
});

test('a number whose digits survive a JavaScript number converts, even past 2^53', () => {
  const { rows, warnings } = parseCsvWithReport('v\n1e16\n10000000000000000\n9007199254740993');
  expect(rows).toEqual([{ v: 1e16 }, { v: 1e16 }, { v: '9007199254740993' }]);
  expect(warnings).toEqual(['Kept 1 number as text because JavaScript would round it. The first is 9007199254740993 on row 4.']);
});
