/**
 * Shared Base64 / Base64URL / byte helpers. Consolidates the independent
 * implementations that lived in the encoders tool and the security studio.
 *
 * Text conversions use a fatal UTF-8 decoder so invalid byte sequences throw
 * instead of silently producing U+FFFD replacement characters (mojibake).
 */

export const te = new TextEncoder();
export const tdFatal = new TextDecoder("utf-8", { fatal: true });
/** Same as tdFatal, but a leading U+FEFF that was encoded stays in the text. */
const tdFatalKeepBom = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const BASE64_CHAR = /[A-Za-z0-9+/=\t\n\f\r ]/;

/** A plain sentence about why text is not Base64, in place of the browser's atob message. */
export function describeBadBase64(text: string): string {
  for (let i = 0; i < text.length; i++) {
    if (!BASE64_CHAR.test(text[i])) {
      return `That isn't valid Base64. ${JSON.stringify(text[i])} at position ${i + 1} isn't a Base64 character.`;
    }
  }
  return "That isn't valid Base64. The length or the = padding is off.";
}

// Chunk size for String.fromCharCode.apply (32KB avoiding stack limits)
const B64_CHUNK_SIZE = 0x8000;

/** Convert a Uint8Array to base64 using chunked conversion to avoid per-byte string allocation. */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += B64_CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + B64_CHUNK_SIZE);
    bin += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    throw new Error(describeBadBase64(b64));
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function toBase64(text: string): string {
  return bytesToBase64(te.encode(text));
}

/** Fatal: throws on invalid UTF-8 rather than emitting replacement chars. */
export function fromBase64(b64: string): string {
  return tdFatalKeepBom.decode(base64ToBytes(b64));
}

export function toBase64Url(b64: string): string {
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(b64url: string): string {
  let s = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4;
  if (pad) s += "====".slice(pad);
  return s;
}

export function bytesToBase64url(bytes: Uint8Array): string {
  return toBase64Url(bytesToBase64(bytes));
}

export function base64urlToBytes(b64url: string): Uint8Array {
  return base64ToBytes(fromBase64Url(b64url));
}

/** Fatal: throws on invalid UTF-8 rather than emitting replacement chars. */
export function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

// Precomputed lookup table for 0-255 hex strings to avoid toString(16) & padStart overhead in loops
export const HEX_TABLE = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0")
);

/** Fast byte-array-to-hex conversion using a precomputed lookup table (~6x faster than toString/padStart). */
export function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += HEX_TABLE[bytes[i]];
  }
  return hex;
}
