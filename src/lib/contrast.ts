/** WCAG thresholds that the badges compare against. */
const THRESHOLDS = [3, 4.5, 7];

/**
 * Display text for a contrast ratio. Two decimals normally; more when rounding to two
 * would print a threshold the ratio does not reach (4.499 would read "4.50").
 */
export function formatContrastRatio(ratio: number): string {
  for (let digits = 2; digits <= 6; digits++) {
    const text = ratio.toFixed(digits);
    const shown = Number(text);
    if (!THRESHOLDS.some((t) => ratio < t && shown >= t)) return `${text}:1`;
  }
  const floored = Math.floor(ratio * 1e6) / 1e6;
  return `${floored.toFixed(6)}:1`;
}

/** Pass/fail decided on the unrounded ratio, as WCAG requires. */
export function contrastVerdict(ratio: number) {
  return {
    ratio,
    ratioStr: formatContrastRatio(ratio),
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
  };
}
