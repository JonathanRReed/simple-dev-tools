const HEX_ONLY = /^[0-9a-f]+$/;
const DIGEST_RUN = /(?<![0-9a-f])[0-9a-f]{32,128}(?![0-9a-f])/;

/**
 * The digest to compare from the Expected field. A bare digest may contain spaces.
 * A sha256sum-style line ("<hex>  file.bin" or "<hex> *file.bin") uses its first hex run.
 */
export function expectedDigest(text: string): string {
  const lower = text.toLowerCase();
  const compact = lower.replace(/\s/g, "");
  if (HEX_ONLY.test(compact) || compact === "") return compact;
  return DIGEST_RUN.exec(lower)?.[0] ?? compact;
}
