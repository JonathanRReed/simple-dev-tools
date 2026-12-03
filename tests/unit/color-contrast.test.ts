import { expect, test } from 'bun:test';
import { parseCssColor, parseLabFunction } from '../../src/lib/color';
import { contrastVerdict, formatContrastRatio } from '../../src/lib/contrast';

// WCAG 2.x formula, written out independently of the tool.
const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (v: number) => lin(v);
const ratioOnWhite = (grey: number) => (1 + 0.05) / (lum(grey) + 0.05);

test('contrast pass/fail uses the unrounded ratio', () => {
  // rgb(118.671995 118.671995 118.671995) on white is just under 4.5:1.
  const r = ratioOnWhite(118.671995);
  expect(r).toBeLessThan(4.5);
  expect(r).toBeGreaterThan(4.495);
  const v = contrastVerdict(r);
  expect(v.aaNormal).toBe(false);
  expect(v.aaaLarge).toBe(false);
  expect(v.aaLarge).toBe(true);
  for (const [ratio, key] of [[2.999, 'aaLarge'], [4.499, 'aaNormal'], [6.999, 'aaaNormal']] as const) {
    expect(contrastVerdict(ratio)[key]).toBe(false);
  }
  expect(contrastVerdict(4.5).aaNormal).toBe(true);
  expect(contrastVerdict(21).aaaNormal).toBe(true);
});

test('the displayed ratio never reads as a threshold the ratio misses', () => {
  expect(formatContrastRatio(4.499)).toBe('4.499:1');
  expect(formatContrastRatio(2.9999)).toBe('2.9999:1');
  expect(formatContrastRatio(6.99999999)).toBe('6.999999:1');
  expect(formatContrastRatio(4.48)).toBe('4.48:1');
  expect(formatContrastRatio(4.5)).toBe('4.50:1');
  expect(formatContrastRatio(21)).toBe('21.00:1');
  const r = ratioOnWhite(118.671995);
  expect(Number(formatContrastRatio(r).slice(0, -2))).toBeLessThan(4.5);
});

const near = (actual: { r: number; g: number; b: number; a: number } | null, expected: [number, number, number, number?]) => {
  expect(actual).not.toBeNull();
  const [r, g, b, a = 1] = expected;
  expect(Math.abs(actual!.r - r)).toBeLessThan(1);
  expect(Math.abs(actual!.g - g)).toBeLessThan(1);
  expect(Math.abs(actual!.b - b)).toBeLessThan(1);
  expect(actual!.a).toBeCloseTo(a, 6);
};

test('oklch, oklab, lab and lch input parse to sRGB', () => {
  // Reference values for sRGB red from CSS Color 4.
  near(parseCssColor('oklch(62.8% 0.2577 29.23)'), [255, 0, 0]);
  near(parseCssColor('oklch(0.628 0.2577 29.23)'), [255, 0, 0]);
  near(parseCssColor('oklab(0.628 0.2249 0.1258)'), [255, 0, 0]);
  near(parseCssColor('lab(54.29% 80.82 69.91)'), [255, 0, 0]);
  near(parseCssColor('lch(54.29 106.84 40.85)'), [255, 0, 0]);
  near(parseCssColor('lab(100 0 0)'), [255, 255, 255]);
  near(parseCssColor('oklch(0 0 none / 50%)'), [0, 0, 0, 0.5]);
  near(parseCssColor('oklch(62.8% 0.2577 0.0812turn)'), [255, 0, 0]);
  // The tool's own OKLCH output for #3b82f6 reads back as that color.
  near(parseCssColor('oklch(62.3% 0.188 259.8)'), [59, 130, 246]);
  // Computed-value form engines return.
  expect(parseLabFunction('oklch(0.6 0.2 30)')).toEqual(parseCssColor('oklch(60% .2 30)'));
});

test('Lab-family parsing refuses malformed input', () => {
  for (const bad of ['oklch(60% 0.2)', 'oklch(60% 0.2 30deg 1)', 'lab(50 40% 2deg)', 'oklch(60deg 0.2 30)', 'lch(50 30 20%)', 'oklch(a b c)']) {
    expect(parseLabFunction(bad)).toBeNull();
  }
});

test('an explicit none alpha is fully transparent, and an omitted alpha is opaque', () => {
  expect(parseLabFunction('oklab(0 0 0 / none)')?.a).toBe(0);
  expect(parseLabFunction('oklch(0.5 0.1 120 / none)')?.a).toBe(0);
  expect(parseLabFunction('oklab(0 0 0)')?.a).toBe(1);
  // Composited over white, a transparent black is white: 1:1, not the 21:1 of opaque black.
  const c = parseLabFunction('oklab(0 0 0 / none)')!;
  const over = (ch: number) => ch * c.a + 255 * (1 - c.a);
  const ratio = (1 + 0.05) / (lum(over(c.r)) * 0.2126 + lum(over(c.g)) * 0.7152 + lum(over(c.b)) * 0.0722 + 0.05);
  expect(ratio).toBeCloseTo(1, 5);
});
