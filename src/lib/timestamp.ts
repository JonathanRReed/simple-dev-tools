export type EpochUnit = 'seconds' | 'milliseconds' | 'microseconds' | 'nanoseconds';
export type TimestampUnit = 'auto' | EpochUnit;
export type Detection = EpochUnit | 'string';
export type ParseResult = { ok: true; date: Date; detected: Detection } | { ok: false };

export const TIMESTAMP_UNITS: readonly TimestampUnit[] = ['auto', 'seconds', 'milliseconds', 'microseconds', 'nanoseconds'];

/** Powers of ten that turn a value in each unit into milliseconds. */
const TO_MS_EXPONENT: Record<EpochUnit, number> = { seconds: 3, milliseconds: 0, microseconds: -3, nanoseconds: -6 };
const MAX_MS = 8_640_000_000_000_000n;

/**
 * Milliseconds for a decimal epoch, computed on the digits so 1.001 seconds is
 * 1001 ms. Precision below one millisecond is truncated toward zero, as Date does.
 */
function epochToMs(value: string, unit: EpochUnit): bigint {
  const negative = value.startsWith('-');
  const unsigned = value.replace(/^[+-]/, '');
  const [whole, fraction = ''] = unsigned.split('.');
  const digits = BigInt(whole + fraction);
  const exponent = TO_MS_EXPONENT[unit] - fraction.length;
  const ms = exponent >= 0 ? digits * 10n ** BigInt(exponent) : digits / 10n ** BigInt(-exponent);
  return negative ? -ms : ms;
}

/** A YYYY-MM-DD date at the start of a string must name a real calendar day. */
function hasImpossibleCalendarDate(value: string): boolean {
  const m = /^([+-]\d{6}|\d{4})-(\d{1,2})-(\d{1,2})(?![\d])/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return true;
  // Day 0 of the next month is the last day of this one.
  const last = new Date(0);
  last.setUTCFullYear(year, month, 0);
  return day > last.getUTCDate();
}

export function parseMoment(raw: string, unit: TimestampUnit = 'auto'): ParseResult {
  const value = raw.trim();
  if (!value) return { ok: false };
  if (/^[+-]?\d+(?:\.\d+)?$/.test(value)) {
    const number = Number(value);
    if (!Number.isFinite(number)) return { ok: false };
    // The numeric grammar above guarantees at most one sign and decimal point.
    // Count integer digits without replace/split temporary strings or arrays.
    const code = value.charCodeAt(0);
    const startIdx = code === 43 || code === 45 ? 1 : 0;
    const dotIdx = value.indexOf('.');
    const endIdx = dotIdx === -1 ? value.length : dotIdx;
    const digits = endIdx - startIdx;
    let leadingZeros = 0;
    while (leadingZeros < digits && value.charCodeAt(startIdx + leadingZeros) === 48) leadingZeros++;
    // 16 significant digits is a modern microsecond epoch and 19 a nanosecond one;
    // leading zeros do not count, so 0000000000000001 stays one second. The
    // 13 digit millisecond rule counts them, as it always has.
    const significant = digits - leadingZeros;
    const detected: EpochUnit = unit !== 'auto' ? unit
      : significant === 19 ? 'nanoseconds'
        : significant === 16 ? 'microseconds'
          : digits === 13 || Math.abs(number) > 1e11 ? 'milliseconds' : 'seconds';
    const ms = epochToMs(value, detected);
    if (ms > MAX_MS || ms < -MAX_MS) return { ok: false };
    return { ok: true, date: new Date(Number(ms)), detected };
  }
  if (unit !== 'auto') return { ok: false };
  if (hasImpossibleCalendarDate(value)) return { ok: false };
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? { ok: false } : { ok: true, date, detected: 'string' };
}
