import { describe, expect, test } from 'bun:test';
import { toCsv } from '../../src/lib/csv';

describe('CSV cell serialization compatibility', () => {
  test('keeps missing, undefined, and null input values empty', () => {
    expect(toCsv([{ a: undefined, b: null, c: 'value' }, { b: undefined, c: null }])).toBe('a,b,c\n,,value\n,,');
    expect(toCsv([{ a: undefined }, { a: null }])).toBe('a\n\n');
  });
});
