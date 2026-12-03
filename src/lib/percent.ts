/** Plain sentence for why decodeURIComponent failed, in place of "URI malformed". */
export function describeBadPercent(text: string): string {
  const bad = /%(?![0-9A-Fa-f]{2})/.exec(text);
  if (bad) {
    const shown = text.slice(bad.index, bad.index + 3);
    return `${JSON.stringify(shown)} at position ${bad.index + 1} isn't a full percent escape. Each % needs two hex digits after it, or write it as %25.`;
  }
  return "The escapes decode to bytes that aren't valid UTF-8 text.";
}

/** Plain sentence for why encodeURIComponent failed. */
export function describeUnencodable(text: string): string {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) { i++; continue; }
    } else if (!(c >= 0xdc00 && c <= 0xdfff)) continue;
    return `Position ${i + 1} holds half of a character (a lone surrogate), which can't be percent-encoded.`;
  }
  return "This text can't be percent-encoded.";
}
