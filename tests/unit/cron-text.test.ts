import { expect, test } from 'bun:test';
import cronstrue from 'cronstrue';
import { CronExpressionParser } from 'cron-parser';
import { describeCron } from '../../src/lib/cron-text';

test('both day fields restricted: the description says "or", like the run list', () => {
  const expr = '0 9 13 * FRI';
  expect(cronstrue.toString(expr, { use24HourTimeFormat: true })).toContain('and on Friday');
  expect(describeCron(expr)).toBe('At 09:00, on day 13 of the month, or on Friday');
  // The runs are the union of the two day sets (January 2026: Fridays 2, 9, 16, 23 and the 13th).
  const it = CronExpressionParser.parse(expr, { tz: 'UTC', currentDate: new Date('2026-01-01T00:00:00Z') });
  const days = Array.from({ length: 5 }, () => it.next().toDate().getUTCDate());
  expect(days).toEqual([2, 9, 13, 16, 23]);
});

test('other day-field shapes keep the month clause and read as "or"', () => {
  expect(describeCron('0 9 13 JAN FRI')).toBe('At 09:00, on day 13 of the month, or on Friday, only in January');
  expect(describeCron('0 9 13,14 * MON-FRI')).toBe('At 09:00, on day 13 and 14 of the month, or Monday through Friday');
  expect(describeCron('0 9 1 * 5#2')).toBe('At 09:00, on day 1 of the month, or on the second Friday of the month');
  expect(describeCron('0 0 9 13 * FRI')).toBe('At 09:00, on day 13 of the month, or on Friday');
});

test('a single restricted day field is described as before', () => {
  for (const expr of ['0 9 13 * *', '0 9 * * FRI', '0 9 ? * FRI', '*/5 * * * *', '@daily']) {
    expect(describeCron(expr)).toBe(cronstrue.toString(expr, { use24HourTimeFormat: true }));
  }
  expect(() => describeCron('')).toThrow();
});

test('a day field that covers every day makes the schedule every day, as the run list shows', () => {
  expect(describeCron('0 9 13 * */1')).toBe('At 09:00');
  expect(describeCron('0 9 */1 * FRI')).toBe('At 09:00');
  expect(describeCron('0 9 13 * 0-6')).toBe('At 09:00');
  expect(describeCron('0 9 1-31 JAN FRI')).toBe('At 09:00, only in January');
  const it = CronExpressionParser.parse('0 9 13 * */1', { tz: 'UTC', currentDate: new Date('2026-01-01T00:00:00Z') });
  expect(Array.from({ length: 3 }, () => it.next().toDate().getUTCDate())).toEqual([1, 2, 3]);
  // Restricting both still reads as "or".
  expect(describeCron('0 9 13 * 1-5')).toBe('At 09:00, on day 13 of the month, or Monday through Friday');
});
