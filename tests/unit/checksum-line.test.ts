import { describe, expect, test } from 'bun:test';

import { detect } from '../../src/lib/detect';

const SHA1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
const SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const SHA384 = '38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b';
const SHA512 =
  'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e';
const MD5 = 'd41d8cd98f00b204e9800998ecf8427e';

const top = (input: string) => detect(input).matches[0];
const kinds = (input: string) => detect(input).matches.map((match) => match.kind);

describe('detect: one line of sha256sum, shasum or md5sum output', () => {
  test('a sha256sum line opens the hash checker with only the digest and the file name', () => {
    expect(top(`${SHA256}  release.tar.gz`)).toMatchObject({
      kind: 'checksum',
      what: 'SHA-256 checksum',
      detail: 'release.tar.gz',
      href: '/tools/hash/',
      params: { expected: SHA256, file: 'release.tar.gz' },
    });
  });

  test('binary mode, marked with an asterisk, keeps the asterisk out of the file name', () => {
    expect(top(`${SHA256} *app.exe`)).toMatchObject({ kind: 'checksum', params: { expected: SHA256, file: 'app.exe' } });
  });

  test('the algorithm comes from the digest length', () => {
    expect(top(`${SHA1}  a.bin`).what).toBe('SHA-1 checksum');
    expect(top(`${SHA384}  a.bin`).what).toBe('SHA-384 checksum');
    expect(top(`${SHA512}  a.bin`).what).toBe('SHA-512 checksum');
  });

  test('an md5sum line is recognised and says plainly the checker has no MD5', () => {
    expect(top(`${MD5}  notes.txt`)).toMatchObject({
      kind: 'checksum',
      what: 'MD5 checksum',
      detail: "the checker can't compute MD5",
      params: { expected: MD5, file: 'notes.txt' },
    });
  });

  test('a trailing newline from the copy is fine, and so is a path or a spaced file name', () => {
    expect(top(`${SHA256}  dist/app-1.2.zip\n`)).toMatchObject({ kind: 'checksum', params: { file: 'dist/app-1.2.zip' } });
    expect(top(`${SHA256}  My Report.pdf`)).toMatchObject({ kind: 'checksum', params: { file: 'My Report.pdf' } });
  });

  test('uppercase hex still counts', () => {
    expect(top(`${SHA256.toUpperCase()}  a.iso`)).toMatchObject({ kind: 'checksum', params: { expected: SHA256.toUpperCase() } });
  });

  test('a bare digest stays a digest', () => {
    expect(kinds(SHA256)).toEqual(['digest']);
  });

  test('a checksum file with several lines is not one line', () => {
    expect(kinds(`${SHA256}  a.bin\n${SHA256}  b.bin`)).not.toContain('checksum');
  });

  test('one space is prose, not a checksum line', () => {
    expect(kinds(`${SHA256} is the hash of the empty string`)).not.toContain('checksum');
    expect(kinds(`${SHA256} release.tar.gz`)).not.toContain('checksum');
  });

  test('prose after two spaces is not a file name', () => {
    expect(kinds(`${SHA256}  is the hash of nothing.`)).not.toContain('checksum');
    expect(kinds(`${SHA256}  see above`)).not.toContain('checksum');
  });

  test('hex of a length no digest has is not a checksum', () => {
    expect(kinds(`${SHA256.slice(0, 63)}  a.bin`)).not.toContain('checksum');
    expect(kinds(`${SHA256}0  a.bin`)).not.toContain('checksum');
    expect(kinds(`abcdef0123  a.bin`)).not.toContain('checksum');
  });

  test('a digest with nothing after the separator, or a non-hex character, is not a checksum line', () => {
    expect(kinds(`${SHA256}  `)).toEqual(['digest']);
    expect(kinds(`${SHA256.slice(0, 63)}g  a.bin`)).not.toContain('checksum');
    expect(kinds(`${SHA256}\ta.bin`)).not.toContain('checksum');
  });

  test('BSD-style tagged output is not this format', () => {
    expect(kinds(`SHA256 (a.bin) = ${SHA256}`)).not.toContain('checksum');
  });
});
