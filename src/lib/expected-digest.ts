const HEX_ONLY = /^[0-9a-f]+$/;
const DIGEST_RUN = /(?<![0-9a-f])[0-9a-f]{32,128}(?![0-9a-f])/;
/** Hex lengths of MD5, SHA-1, SHA-256, SHA-384 and SHA-512. */
const DIGEST_LENGTHS = new Set([32, 40, 64, 96, 128]);

/**
 * One line of `sha256sum`, `shasum` or `md5sum` output: a digest, two spaces
 * (or a space and `*` for binary mode), then the file name. The line is split
 * at that separator before any whitespace is touched, so a file name made of
 * hex never runs into the digest. Shared by Home and the Expected field.
 */
const CHECKSUM_LINE = /^([0-9a-f]+)(?: {2}| \*)(\S.*)$/i;

export function parseChecksumLine(line: string): { digest: string; file: string } | null {
  const match = CHECKSUM_LINE.exec(line);
  if (!match || !DIGEST_LENGTHS.has(match[1].length)) return null;
  return { digest: match[1], file: match[2] };
}

/**
 * The digest to compare from the Expected field. A bare digest may contain spaces.
 * A sha256sum-style line ("<hex>  file.bin" or "<hex> *file.bin") gives its digest.
 */
export function expectedDigest(text: string): string {
  const lower = text.toLowerCase();
  const compact = lower.replace(/\s/g, "");
  if (compact === "") return compact;
  // A digest pasted in groups is still one digest.
  if (HEX_ONLY.test(compact) && DIGEST_LENGTHS.has(compact.length)) return compact;
  const line = parseChecksumLine(lower.trim());
  if (line) return line.digest;
  if (HEX_ONLY.test(compact)) return compact;
  return DIGEST_RUN.exec(lower)?.[0] ?? compact;
}
