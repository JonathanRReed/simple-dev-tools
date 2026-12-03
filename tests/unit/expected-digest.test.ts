import { expect, test } from 'bun:test';

import { detect } from '../../src/lib/detect';
import { expectedDigest, parseChecksumLine } from '../../src/lib/expected-digest';

const SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

test('a file named in hex is not added to the digest', () => {
  expect(expectedDigest(`${SHA256}  deadbeef`)).toBe(SHA256);
  expect(expectedDigest(`${SHA256} *deadbeef\n`)).toBe(SHA256);
  expect(detect(`${SHA256}  deadbeef`).matches[0]).toMatchObject({ kind: 'checksum', params: { expected: SHA256, file: 'deadbeef' } });
});

test('a file name with spaces and no extension is still a checksum line in the Expected field', () => {
  expect(parseChecksumLine(`${SHA256}  README final`)).toEqual({ digest: SHA256, file: 'README final' });
  expect(expectedDigest(`${SHA256}  README final`)).toBe(SHA256);
});

test('a bare digest, even with spaces in it, is still read as one digest', () => {
  expect(expectedDigest(SHA256.toUpperCase())).toBe(SHA256);
  expect(expectedDigest(SHA256.match(/.{8}/g)!.join(' '))).toBe(SHA256);
  // Split in two halves with two spaces: the whole is a SHA-512-length run, so it stays one digest.
  const sha512 = `${SHA256}${SHA256}`;
  expect(expectedDigest(`${SHA256}  ${SHA256}`)).toBe(sha512);
  expect(expectedDigest('')).toBe('');
});
