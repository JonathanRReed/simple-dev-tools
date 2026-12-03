import { expect, test } from 'bun:test';
import { fromBase64 } from '../../src/lib/base64';

test('Base64 decode keeps an encoded leading byte-order mark and explains bad input', () => {
  expect(fromBase64('77u/YQ==')).toBe(Buffer.from('77u/YQ==', 'base64').toString('utf8'));
  expect(fromBase64('77u/YQ==')).toBe('﻿a');
  expect(() => fromBase64('!!!notbase64')).toThrow('That isn\'t valid Base64. "!" at position 1 isn\'t a Base64 character.');
  expect(() => fromBase64('abcde')).toThrow('The length or the = padding is off.');
});

import QRCode from 'qrcode';
import { qrCapacityText, qrFit, qrSizeNote } from '../../src/lib/qr';
import { describeBadPercent, describeUnencodable } from '../../src/lib/percent';

test('QR capacity comes from the encoder, so 2,332 digits fit at level M', () => {
  const digits = '9'.repeat(2332);
  const fit = qrFit(digits, 2332, 'M');
  expect(fit).toEqual({ fits: true, version: QRCode.create(digits, { errorCorrectionLevel: 'M' }).version });
  expect(qrCapacityText(2332, 'M', fit)).not.toContain('Too long');
  const text = 'x'.repeat(2332);
  expect(() => QRCode.create(text, { errorCorrectionLevel: 'M' })).toThrow();
  expect(qrFit(text, 2332, 'M').fits).toBe(false);
  expect(qrCapacityText(2332, 'M', qrFit(text, 2332, 'M'))).toBe('Too long for a QR code at level M. This is 2,332 bytes, and level M holds 2,331 bytes of ordinary text. Digits-only text can go longer.');
  expect(qrFit('x'.repeat(2331), 2331, 'M').fits).toBe(true);
});

test('QR size note says the range and the size actually used', () => {
  expect(qrSizeNote('256')).toBe('Size is 128 to 1024 px.');
  expect(qrSizeNote('0')).toBe('Drawn at 128 px. Size is 128 to 1024 px.');
  expect(qrSizeNote('-5')).toBe('Drawn at 128 px. Size is 128 to 1024 px.');
  expect(qrSizeNote('99999')).toBe('Drawn at 1024 px. Size is 128 to 1024 px.');
  expect(qrSizeNote('')).toBe("Not a number, so it's drawn at 256 px. Size is 128 to 1024 px.");
});

test('URL decode and encode errors are plain sentences', () => {
  expect(() => decodeURIComponent('%E0%A4%A')).toThrow();
  expect(describeBadPercent('%E0%A4%A')).toBe('"%A" at position 7 isn\'t a full percent escape. Each % needs two hex digits after it, or write it as %25.');
  expect(describeBadPercent('%FF')).toBe("The escapes decode to bytes that aren't valid UTF-8 text.");
  expect(() => encodeURIComponent('a\uD800b')).toThrow();
  expect(describeUnencodable('a\uD800b')).toBe("Position 2 holds half of a character (a lone surrogate), which can't be percent-encoded.");
});

test('the note about fitting past the byte limit is true for capital letters as well as digits', () => {
  const caps = 'A'.repeat(2500);
  const fit = qrFit(caps, 2500, 'M');
  expect(fit.fits).toBe(true);
  expect(qrCapacityText(2500, 'M', fit)).toBe('2,500 bytes. It fits at level M because the encoder packs digits and capital letters tighter than ordinary text.');
  const digits = '1'.repeat(2500);
  expect(qrCapacityText(2500, 'M', qrFit(digits, 2500, 'M'))).toContain('packs digits and capital letters tighter');
});
