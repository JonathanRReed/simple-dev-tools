import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { claimTimeStatus, decodeJwtPart, serializeJwtJson, setJwtJsonMember, stripBearer } from '../../src/lib/jwt';

const b64url = (text: string) => Buffer.from(text, 'utf8').toString('base64url');

test('JWT decode shows numeric claims above 2^53 exactly', () => {
  const part = decodeJwtPart(b64url('{"id":9007199254740993,"n":1.5}'));
  expect(part.ok).toBe(true);
  if (part.ok) expect(part.text).toBe('{\n  "id": 9007199254740993,\n  "n": 1.5\n}');
});

test('JWT decode rejects a payload that is not valid UTF-8', () => {
  const part = decodeJwtPart('eyJ4Ijoi_yJ9');
  expect(Buffer.from('eyJ4Ijoi_yJ9', 'base64url')).toContain(0xff);
  expect(part).toEqual({ ok: false, error: "It decodes to bytes that aren't valid UTF-8 text." });
});

test('JWT decode errors are plain sentences, not browser text', () => {
  expect(decodeJwtPart('@@@@')).toEqual({ ok: false, error: '"@" at position 1 isn\'t a base64url character.' });
  expect(decodeJwtPart('a')).toEqual({ ok: false, error: "It isn't valid base64url. The length is off." });
});

test('a pasted Authorization header value is accepted', () => {
  expect(stripBearer('  Bearer eyJ.a.b \n')).toBe('eyJ.a.b');
  expect(stripBearer('bearer\teyJ.a.b')).toBe('eyJ.a.b');
  expect(stripBearer('eyJ.a.b')).toBe('eyJ.a.b');
});

test('signing keeps large numeric claims exactly as written', () => {
  const payload = serializeJwtJson('{\n  "id": 9007199254740993,\n  "ok": true\n}');
  expect(payload).toBe('{"id":9007199254740993,"ok":true}');
  expect(serializeJwtJson('{"a": 1, "b": [1.5, "x"]}')).toBe(JSON.stringify({ a: 1, b: [1.5, 'x'] }));
  // Same bytes a reference signer would sign.
  const data = `${b64url('{"alg":"HS256"}')}.${b64url(payload)}`;
  const sig = createHmac('sha256', 'k').update(data).digest('base64url');
  expect(Buffer.from(data.split('.')[1], 'base64url').toString()).toContain('9007199254740993');
  expect(sig.length).toBe(43);
});

test('exp or nbf that is present but not a number is invalid', () => {
  expect(claimTimeStatus({ exp: 'tomorrow', iat: 1e20 }, 1_700_000_000)).toEqual({ label: 'Invalid exp', tone: 'bad' });
  expect(claimTimeStatus({ nbf: null }, 1_700_000_000).label).toBe('Invalid nbf');
  expect(claimTimeStatus({ exp: '1', nbf: '2' }, null).label).toBe('Invalid exp and nbf');
  expect(claimTimeStatus({ exp: 1_800_000_000 }, 1_700_000_000).label).toBe('Within validity window');
  expect(claimTimeStatus({ exp: 1_600_000_000 }, 1_700_000_000).label).toBe('Expired');
  expect(claimTimeStatus({ nbf: 1_800_000_000 }, 1_700_000_000).label).toBe('Not yet valid');
  expect(claimTimeStatus({}, 1_700_000_000).label).toBe('Within validity window');
});

test('a helper that rewrites the payload keeps a large id exactly', () => {
  const next = setJwtJsonMember('{"id":9007199254740993}', 'iat', 1_700_000_000);
  expect(next).toBe('{\n  "id": 9007199254740993,\n  "iat": 1700000000\n}');
  // The header goes through the same exact handling when it is signed.
  expect(serializeJwtJson('{"alg":"none","kid":9007199254740993}', { alg: 'HS256' })).toBe('{"alg":"HS256","kid":9007199254740993}');
});

describe('a browser without JSON.rawJSON', () => {
  const raw = (JSON as { rawJSON?: unknown }).rawJSON;
  beforeEach(() => {
    delete (JSON as { rawJSON?: unknown }).rawJSON;
  });
  afterEach(() => {
    (JSON as { rawJSON?: unknown }).rawJSON = raw;
  });

  test('decoding shows the original JSON text instead of a rounded copy', () => {
    const part = decodeJwtPart(b64url('{"id":9007199254740993}'));
    expect(part.ok && part.text).toBe('{"id":9007199254740993}');
    // Nothing to round: the usual pretty print.
    const plain = decodeJwtPart(b64url('{"id":1}'));
    expect(plain.ok && plain.text).toBe('{\n  "id": 1\n}');
  });

  test('a payload helper refuses rather than round', () => {
    expect(() => setJwtJsonMember('{"id":9007199254740993}', 'iat', 1)).toThrow("can't hold exactly");
    expect(() => serializeJwtJson('{"kid":9007199254740993}', { alg: 'HS256' })).toThrow("can't hold exactly");
    expect(setJwtJsonMember('{"id":1}', 'iat', 2)).toBe('{\n  "id": 1,\n  "iat": 2\n}');
  });
});
