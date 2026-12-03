import { expect, test } from 'bun:test';
import { buildOutput, extractQuery, firstMalformedRow, parseRows } from '../../src/lib/query-rows';

let n = 0;
const id = () => `r${n++}`;
const roundTrip = (input: string, mode: 'query' | 'url' = 'query') => {
  const { base, query } = extractQuery(input);
  const rows = parseRows(query, true, true, id);
  return { rows, out: buildOutput(rows, mode, base, true) };
};

test('a malformed escape does not change other characters and is not double-encoded', () => {
  const { rows, out } = roundTrip('?x=hello+%zz&good=%20and%zz');
  // Decoded view matches URLSearchParams, which keeps a malformed % as typed.
  const reference = new URLSearchParams('x=hello+%zz&good=%20and%zz');
  expect(rows.map((r) => r.value)).toEqual([reference.get('x')!, reference.get('good')!]);
  expect(out).toBe('x=hello+%zz&good=%20and%zz');
  expect(firstMalformedRow(rows)).toBe(0);
});

test('a bad UTF-8 run and a lone % are kept as typed and flagged', () => {
  const { rows, out } = roundTrip('?a=%E0%A4%A&b=%&c=ok%20fine');
  expect(out).toBe('a=%E0%A4%A&b=%&c=ok+fine');
  expect(rows.map((r) => r.valueRaw)).toEqual(['%E0%A4%A', '%', null]);
  expect(rows[2].value).toBe('ok fine');
});

test('valueless keys stay valueless, empty values keep their =', () => {
  expect(roundTrip('?d&e=&f=1').out).toBe('d&e=&f=1');
});

test('well-formed queries round trip like URLSearchParams', () => {
  const input = 'q=hello+world&page=1&filters=active&filters=paid&x=%E9%9B%AA&y=a%2Bb';
  const { rows, out } = roundTrip(input);
  expect(rows.map((r) => [r.key, r.value])).toEqual([...new URLSearchParams(input)]);
  expect(out).toBe(new URLSearchParams(input).toString());
  expect(firstMalformedRow(rows)).toBe(-1);
});

test('Full URL mode keeps mailto: and other schemes without an origin', () => {
  expect(new URL('mailto:a@example.test').origin).toBe('null');
  expect(roundTrip('mailto:a@example.test?subject=test', 'url').out).toBe('mailto:a@example.test?subject=test');
  expect(roundTrip('https://tools.example.com/search?q=1#frag', 'url').out).toBe('https://tools.example.com/search?q=1');
});

test('one bad byte stays as typed while the valid escapes after it still decode', () => {
  const { rows, out } = roundTrip('?x=%FF%41+Z');
  expect(rows[0].value).toBe('%FFA Z');
  expect(rows[0].valueRaw).toBe('%FF%41+Z');
  // The raw cell is what goes to the output.
  expect(out).toBe('x=%FF%41+Z');
  // A valid multi-byte character next to a bad byte still decodes.
  expect(roundTrip('?y=%E9%9B%AA%FF').rows[0].value).toBe('雪%FF');
  expect(roundTrip('?z=%E0%A4%A').rows[0].value).toBe('%E0%A4%A');
});
