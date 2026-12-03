import { describe, expect, test } from 'bun:test';

import { detect } from '../../src/lib/detect';

const top = (input: string) => detect(input).matches[0];
const kinds = (input: string) => detect(input).matches.map((match) => match.kind);

const JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.' +
  'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('detect: tokens copied with their header', () => {
  test('a Bearer token opens the JWT tool without the prefix', () => {
    expect(top(`Bearer ${JWT}`)).toMatchObject({ kind: 'jwt', href: '/studio/security/', params: { jwt: JWT } });
    expect(top(`bearer   ${JWT}`)).toMatchObject({ kind: 'jwt', params: { jwt: JWT } });
  });

  test('a whole Authorization header line opens the JWT tool without the prefix', () => {
    expect(top(`Authorization: Bearer ${JWT}`)).toMatchObject({ kind: 'jwt', params: { jwt: JWT } });
    expect(top(`authorization:Bearer ${JWT}`)).toMatchObject({ kind: 'jwt', params: { jwt: JWT } });
  });

  test('Bearer followed by something that is not a JWT is still not a JWT', () => {
    expect(kinds('Bearer abc.def.ghi')).not.toContain('jwt');
    expect(kinds('Bearer of bad news')).not.toContain('jwt');
  });
});

describe('detect: high-resolution epochs', () => {
  test('16 digits are Unix microseconds, passed through unchanged', () => {
    expect(top('1700000000000000')).toMatchObject({
      kind: 'timestamp',
      what: 'Unix time, in microseconds',
      detail: '2023-11-14T22:13:20Z',
      href: '/tools/timestamp/',
      params: { v: '1700000000000000' },
    });
  });

  test('19 digits are Unix nanoseconds, passed through unchanged', () => {
    expect(top('1700000000123456789')).toMatchObject({
      kind: 'timestamp',
      what: 'Unix time, in nanoseconds',
      detail: '2023-11-14T22:13:20.123Z',
      params: { v: '1700000000123456789' },
    });
  });

  test('ten digits stay seconds and other lengths stay unmatched', () => {
    expect(top('1700000000')).toMatchObject({ kind: 'timestamp', what: 'Unix time, in seconds' });
    expect(kinds('17000000000000')).not.toContain('timestamp');
    expect(kinds('170000000000000000')).not.toContain('timestamp');
  });
});

describe('detect: rows from the detector table', () => {
  test('a regex literal with a flag and no special characters is a regex', () => {
    expect(top('/abc/i')).toMatchObject({ kind: 'regex', params: { p: 'abc', f: 'i' } });
    // Paths keep their unescaped slashes, so they stay paths.
    expect(kinds('/usr/local/')).not.toContain('regex');
    expect(kinds('/usr/bin/s')).not.toContain('regex');
  });

  test('SQL that starts with a comment is SQL', () => {
    expect(top('-- note\nSELECT 1;')).toMatchObject({ kind: 'sql', href: '/sqlite/', params: { sql: '-- note\nSELECT 1;' } });
    expect(top('/* seed */\nINSERT INTO t VALUES (1);').kind).toBe('sql');
  });

  test('a terminated SELECT without FROM is SQL', () => {
    expect(top('SELECT CURRENT_DATE;')).toMatchObject({ kind: 'sql', detail: 'SELECT statement' });
  });

  test('prose that starts with a SQL or Mermaid word is not SQL or Mermaid', () => {
    for (const prose of [
      'select one item from the list',
      'journey to the center of the earth',
      'gantt chart for next week',
      'pie in the sky',
      'timeline for the launch',
    ]) {
      expect(kinds(prose)).not.toContain('sql');
      expect(kinds(prose)).not.toContain('mermaid');
    }
  });

  test('real SELECTs and keyword-only diagrams still match', () => {
    expect(top('select name from users').kind).toBe('sql');
    expect(top('SELECT name FROM users;').kind).toBe('sql');
    expect(top('select * from users where id = 1').kind).toBe('sql');
    expect(top('journey\n  title My day\n  section Go\n    Wake: 5: Me').kind).toBe('mermaid');
    expect(top('gantt\n  title Plan\n  section A\n  Task :a1, 2026-01-01, 3d').kind).toBe('mermaid');
    expect(top('pie title Pets\n  "Dogs" : 3').kind).toBe('mermaid');
    expect(top('pie\n  "Dogs" : 3').kind).toBe('mermaid');
  });

  test('Mermaid that starts with %% comments is Mermaid', () => {
    const code = '%% comment\nflowchart LR\nA-->B';
    expect(top(code)).toMatchObject({ kind: 'mermaid', detail: 'flowchart', params: { code } });
  });

  test('an impossible calendar date is not offered as a date', () => {
    expect(kinds('2026-02-30')).not.toContain('timestamp');
    expect(kinds('2026-02-30T10:00:00Z')).not.toContain('timestamp');
    expect(top('2024-02-29').kind).toBe('timestamp');
    expect(top('2026-12-02').kind).toBe('timestamp');
  });
});

describe('detect: exact text reaches exact-text tools', () => {
  test('hash, Base64 and QR get the pasted text byte for byte', () => {
    const input = ' hello\n';
    const { fallbacks } = detect(input);
    const byKind = Object.fromEntries(fallbacks.map((item) => [item.kind, item.params]));
    expect(byKind['text-hash']).toEqual({ text: input });
    expect(byKind['text-base64']).toMatchObject({ b: input, bm: 'encode' });
    expect(byKind['text-qr']).toMatchObject({ q: input });
  });

  test('the diff tool gets multi-line text byte for byte', () => {
    const input = '\tfirst line\nsecond line\n\n';
    const diff = detect(input).fallbacks.find((item) => item.kind === 'text-diff');
    expect(diff?.params).toEqual({ a: input });
  });
});

test('detect: multi-line SELECTs with table aliases stay SQL', () => {
  expect(top('SELECT u.id\nFROM users u\nJOIN orders o ON o.user_id = u.id').kind).toBe('sql');
  expect(top('select id from users u where u.id = 1').kind).toBe('sql');
  expect(kinds('select a color you like')).not.toContain('sql');
});

test('a hex color one digit off is still offered to the color tool, which says why it is not valid', async () => {
  const { detect } = await import('../../src/lib/detect');
  const color = detect('#e1bb6').matches.find((m) => m.kind === 'color');
  expect(color).toMatchObject({ href: '/tools/color/', params: { c: '#e1bb6' }, detail: '5 hex digits, not a valid length' });
  expect(color?.swatch).toBeUndefined();
  expect(detect('#e1bb621').matches.find((m) => m.kind === 'color')?.detail).toBe('7 hex digits, not a valid length');
  // Too short to be a near miss, and plain words, stay out.
  expect(detect('#1').matches.map((m) => m.kind)).not.toContain('color');
});
