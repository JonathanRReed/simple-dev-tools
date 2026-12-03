import { expect, test } from 'bun:test';
import { parseMoment } from '../../src/lib/timestamp';

const iso = (raw: string, unit: Parameters<typeof parseMoment>[1] = 'auto') => {
  const r = parseMoment(raw, unit);
  return r.ok ? r.date.toISOString() : null;
};

test('16-digit epochs are microseconds and 19-digit epochs are nanoseconds in auto mode', () => {
  const µs = parseMoment('1700000000000000');
  expect(µs).toEqual({ ok: true, detected: 'microseconds', date: new Date('2023-11-14T22:13:20.000Z') });
  const ns = parseMoment('1700000000123456789');
  expect(ns).toEqual({ ok: true, detected: 'nanoseconds', date: new Date(1700000000123) });
  expect(parseMoment('1700000000000').ok && parseMoment('1700000000000')).toMatchObject({ detected: 'milliseconds' });
  expect(parseMoment('1700000000')).toMatchObject({ detected: 'seconds' });
});

test('microseconds and nanoseconds can be chosen explicitly', () => {
  expect(iso('1500', 'microseconds')).toBe('1970-01-01T00:00:00.001Z');
  expect(iso('1700000000000000000', 'nanoseconds')).toBe('2023-11-14T22:13:20.000Z');
  expect(iso('-1500', 'microseconds')).toBe('1969-12-31T23:59:59.999Z');
});

test('decimal seconds are converted with decimal arithmetic', () => {
  expect(1.001 * 1000).not.toBe(1001);
  expect(parseMoment('1.001', 'seconds')).toMatchObject({ ok: true, date: new Date(1001) });
  expect(parseMoment('-1.001', 'seconds')).toMatchObject({ ok: true, date: new Date(-1001) });
  expect(parseMoment('1700000000.123', 'seconds')).toMatchObject({ date: new Date(1700000000123) });
});

test('impossible calendar dates are refused like month 13', () => {
  for (const raw of ['2024-02-30', '2023-02-29', '2024-04-31', '2024-02-30T10:00:00Z', '2024-13-01', '2024-00-10']) {
    expect(parseMoment(raw)).toEqual({ ok: false });
  }
  expect(iso('2024-02-29')).toBe('2024-02-29T00:00:00.000Z');
  expect(iso('2024-04-30T10:00:00Z')).toBe('2024-04-30T10:00:00.000Z');
  expect(iso('Mar 14 2024 00:00:00 GMT')).toBe('2024-03-14T00:00:00.000Z');
});

test('leading zeros do not count toward the digits that pick the unit', () => {
  expect(parseMoment('0000000000000001')).toMatchObject({ ok: true, detected: 'seconds' });
  expect(iso('0000000000000001')).toBe('1970-01-01T00:00:01.000Z');
  expect(parseMoment('-0001700000000000000')).toMatchObject({ detected: 'microseconds' });
});

test('Home hands the unit it read to the converter, so a saved unit cannot misread it', async () => {
  const { detect } = await import('../../src/lib/detect');
  const handed = (input: string) => detect(input).matches.find((m) => m.kind === 'timestamp')?.params;
  expect(handed('1700000000000000000')).toEqual({ v: '1700000000000000000', unit: 'nanoseconds' });
  expect(handed('1700000000000000')).toEqual({ v: '1700000000000000', unit: 'microseconds' });
  expect(handed('1700000000000')).toEqual({ v: '1700000000000', unit: 'milliseconds' });
  expect(handed('1700000000')).toEqual({ v: '1700000000', unit: 'seconds' });
  // A date string is only read in Auto.
  expect(handed('2024-03-14T15:09:26Z')).toEqual({ v: '2024-03-14T15:09:26Z', unit: 'auto' });
  // What the converter shows under the handed unit is what Home previewed.
  const match = detect('1700000000000000000').matches[0];
  const shown = parseMoment(match.params.v, match.params.unit as 'nanoseconds');
  expect(shown.ok && shown.date.toISOString().replace('.000Z', 'Z')).toBe(match.detail ?? '');
  // Sixteen characters with one significant digit is not a microsecond epoch.
  expect(handed('0000000000000001')).toBeUndefined();
});
