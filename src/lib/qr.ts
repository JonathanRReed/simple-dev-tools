import QRCode from "qrcode";

export const QR_MIN = 128;
export const QR_MAX = 1024;
export const QR_DEFAULT = 256;

export type QrLevel = "L" | "M" | "Q" | "H";

// Byte-mode capacities per ECC level for a version 40 code. Text up to this many
// UTF-8 bytes always fits; longer text may still fit when the encoder can use
// numeric or alphanumeric mode, so the encoder has the final say.
export const QR_BYTE_CAPACITY: Record<QrLevel, number> = {
  L: 2953,
  M: 2331,
  Q: 1663,
  H: 1273,
};

/** Parse + clamp a QR size; falls back to the default on NaN. */
export function clampQrSize(raw: string): number {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return QR_DEFAULT;
  return Math.min(QR_MAX, Math.max(QR_MIN, n));
}

/** Hint under the size field. When the typed value is not used as is, it says what is. */
export function qrSizeNote(raw: string): string {
  const range = `${QR_MIN} to ${QR_MAX} px.`;
  const n = parseInt(raw, 10);
  const size = clampQrSize(raw);
  if (!Number.isFinite(n)) return `Not a number, so it's drawn at ${size} px. Size is ${range}`;
  if (n !== size || String(n) !== raw.trim()) return `Drawn at ${size} px. Size is ${range}`;
  return `Size is ${range}`;
}

/** Whether the encoder fits the text at this level, and in which version. */
export function qrFit(text: string, bytes: number, level: QrLevel): { fits: boolean; version: number | null } {
  if (bytes <= QR_BYTE_CAPACITY[level] && bytes > 0) return { fits: true, version: null };
  if (bytes === 0) return { fits: true, version: null };
  try {
    return { fits: true, version: QRCode.create(text, { errorCorrectionLevel: level }).version as number };
  } catch {
    return { fits: false, version: null };
  }
}

/** Field hint or error for the QR text. */
export function qrCapacityText(bytes: number, level: QrLevel, fit: { fits: boolean; version: number | null }): string {
  const count = bytes.toLocaleString("en-US");
  const cap = QR_BYTE_CAPACITY[level].toLocaleString("en-US");
  if (!fit.fits) return `Too long for a QR code at level ${level}. This is ${count} bytes, and level ${level} holds ${cap} bytes of ordinary text. Digits-only text can go longer.`;
  if (fit.version !== null) return `${count} bytes. It fits at level ${level} because the encoder packs digits and capital letters tighter than ordinary text.`;
  return `${count} of ${cap} bytes at level ${level}`;
}
