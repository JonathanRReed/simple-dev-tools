import { describe, expect, test } from 'bun:test';

import { detect } from '../../src/lib/detect';
import { rackMatches } from '../../src/lib/rack-match';
import { getToolPage } from '../../src/lib/site';

/** The rack keys `text` lights, as their keyboard legends. */
const keys = (text: string) =>
  [...rackMatches(text).keys()].map((route) => getToolPage(route)?.legend).sort();

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'rack' })}.c2ln`;
const SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

// One sample per kind the launcher offers, with the keys it should light.
// Legends: 1 API Snippet, 2 Querystring, 3 Encoders & QR, 4 JSON, 5 SQLite,
// Q Schema, W Regex, E Diff, R Markdown, T Timestamp, A IDs & cron,
// S Security, D Hash, F Mermaid, G Color.
const CASES: [kind: string, sample: string, lit: string[]][] = [
  ['jwt', JWT, ['S']],
  ['uuid', '3f2504e0-4f89-41d3-9a0c-0305e82c3301', ['A']],
  ['ulid', '01ARZ3NDEKTSV4RRFFQ69G5FAV', ['A']],
  ['timestamp', '1700000000', ['T']],
  ['color', '#e1bb62', ['G']],
  ['digest', SHA256, ['D']],
  ['checksum', `${SHA256}  release.tar.gz`, ['D']],
  ['cron', '*/15 9-17 * * 1-5', ['A']],
  ['regex', '/^\\d{3}-\\d{4}$/g', ['W']],
  ['url-query', 'https://example.com/search?q=rack&page=2', ['1', '2']],
  ['url', 'https://example.com/docs', ['1']],
  ['query', 'a=1&b=2', ['2']],
  ['percent', 'hello%20there%21', ['3']],
  ['base64', 'aGVsbG8gZnJvbSB0aGUgYmVuY2g=', ['3']],
  ['json', '{ "team": "Platform", "active": true }', ['4']],
  ['json-invalid', '{ "team": "Platform", }', ['4']],
  ['schema', '{ "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object" }', ['4', 'Q']],
  ['openapi', 'openapi: 3.1.0\ninfo:\n  title: Bench\n  version: 1.0.0\npaths: {}', ['4', 'Q']],
  ['yaml', 'name: bench\nkeys: 15\nthemes: 8', ['4']],
  ['csv', 'name,keys\nbench,15\nrack,15', ['4']],
  ['markdown', '# Bench\n\n- one key\n- another key', ['R']],
  ['mermaid', 'graph TD\n  A --> B', ['F']],
  ['sql', 'SELECT * FROM tools;', ['5']],
];

describe('rack keys light for what the paste slot recognises', () => {
  for (const [kind, sample, lit] of CASES) {
    test(`${kind} lights ${lit.join(' and ')}`, () => {
      // The sample really is the kind it stands for.
      expect(detect(sample).matches.map((match) => match.kind)).toContain(kind);
      expect(keys(sample)).toEqual([...lit].sort());
    });
  }

  test('every kind the detector can return is covered here', async () => {
    const source = await Bun.file(new URL('../../src/lib/detect.ts', import.meta.url)).text();
    const declared = new Set([...source.matchAll(/kind: "([\w-]+)"/g)].map((match) => match[1]));
    // Schema detections take their kind from a variable: "openapi" or "schema".
    declared.add('schema');
    const covered = new Set(CASES.map(([kind]) => kind));
    // The text-* kinds are the plain-text fallbacks, and a URL's QR code is a
    // use of any text. None of them light a key.
    const missing = [...declared].filter((kind) => !kind.startsWith('text-') && kind !== 'url-qr' && !covered.has(kind));
    expect(missing).toEqual([]);
    expect(declared.size).toBeGreaterThan(20);
  });

  test('the plain-text fallbacks light nothing', () => {
    const prose = 'just some ordinary words to think about';
    expect(detect(prose).fallbacks.map((item) => item.kind)).toContain('text-hash');
    expect(keys(prose)).toEqual([]);
  });

  test('a URL is offered as a QR code but does not light the QR key', () => {
    const url = 'https://example.com/docs';
    expect(detect(url).matches.map((match) => match.kind)).toContain('url-qr');
    expect(keys(url)).not.toContain('3');
  });

  test('a tool name and an empty box light nothing', () => {
    expect(keys('regex')).toEqual([]);
    expect(keys('')).toEqual([]);
    expect(keys('   \n  ')).toEqual([]);
  });

  test('each lit key carries the detection that opens it, first match wins', () => {
    const lit = rackMatches('https://example.com/search?q=rack');
    expect(lit.get('/tools/query')).toMatchObject({ kind: 'url-query', params: { q: 'https://example.com/search?q=rack' } });
    expect(lit.get('/api-snippet')).toMatchObject({ kind: 'url', params: { url: 'https://example.com/search?q=rack', method: 'GET' } });
  });
});
