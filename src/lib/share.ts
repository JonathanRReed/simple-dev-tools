import { compressSync, decompressSync } from "fflate";

import { readHandoff } from "@/lib/handoff";
import {
  bytesToBase64url,
  base64urlToBytes,
  te,
  tdFatal,
} from "@/lib/base64";

/**
 * Shareable-state encoding for tool URLs.
 *
 * Small payloads go straight into URLSearchParams. Large payloads (JSON
 * documents, Mermaid sources, SQL) are gzip-compressed with fflate and
 * base64url-encoded, then placed in the URL hash so we never hit static-host
 * query-length limits or trigger refetches. Format: `#s=1:<payload>`.
 *
 * All APIs are synchronous, so hydration can happen in a layout effect with no
 * async race against user input. Reads are bounded by MAX_DECOMPRESSED_LENGTH,
 * and so are writes, before compressing; writes are also bounded after the
 * fact by MAX_SHARE_ENCODED_LENGTH, which buildShareUrl checks once the
 * payload is encoded.
 */

const SHARE_VERSION = 1;
/** Payloads above this many chars get compressed. */
const COMPRESS_THRESHOLD = 400;
/** Hard cap on the encoded `#s=` payload (chars). ~32k stays within
 * Firefox/Safari practical URL limits and bounds compression time. */
const MAX_SHARE_ENCODED_LENGTH = 32_000;
/** Hard cap on the decompressed JSON accepted when reading a share. */
const MAX_DECOMPRESSED_LENGTH = 2_000_000;

export type ShareParams = Record<string, string>;

/** Thrown by buildShareUrl/encodeShareState when the state is too large to share. */
export class ShareUrlTooLargeError extends Error {
  readonly encodedLength: number;
  constructor(encodedLength: number) {
    super(
      `That share link is too large (${encodedLength.toLocaleString()} characters). Copy the content instead, or download it as a file.`
    );
    this.name = "ShareUrlTooLargeError";
    this.encodedLength = encodedLength;
  }
}

function encodeRaw(params: ShareParams): string {
  const search = new URLSearchParams(params);
  return search.toString();
}

function decodeRaw(raw: string): ShareParams | null {
  try {
    const params: ShareParams = {};
    const search = new URLSearchParams(raw);
    search.forEach((value, key) => {
      params[key] = value;
    });
    return Object.keys(params).length > 0 ? params : null;
  } catch {
    return null;
  }
}

function encodeCompressed(params: ShareParams): string {
  const json = JSON.stringify(params);
  const compressed = compressSync(te.encode(json), { level: 6 });
  return `${SHARE_VERSION}:${bytesToBase64url(compressed)}`;
}

function decodeCompressed(payload: string): ShareParams | null {
  const rest = payload.slice(`${SHARE_VERSION}:`.length);
  try {
    const bytes = base64urlToBytes(rest);
    if (bytes.length > MAX_DECOMPRESSED_LENGTH) return null;
    const json = tdFatal.decode(decompressSync(bytes));
    if (json.length > MAX_DECOMPRESSED_LENGTH) return null;
    const parsed: unknown = JSON.parse(json);
    if (parsed === null || typeof parsed !== "object") return null;
    const params: ShareParams = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") params[key] = value;
    }
    return Object.keys(params).length > 0 ? params : null;
  } catch {
    return null;
  }
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const hasLoneSurrogate = (value: string) => LONE_SURROGATE.test(value);

/** Encode share params into the value for the `s` hash/query component. */
export function encodeShareState(params: ShareParams): string {
  // Refuse what decodeCompressed would refuse, so no link is made that opens empty.
  const jsonLength = JSON.stringify(params).length;
  if (jsonLength > MAX_DECOMPRESSED_LENGTH) throw new ShareUrlTooLargeError(jsonLength);
  const raw = encodeRaw(params);
  // URLSearchParams turns a lone UTF-16 surrogate into U+FFFD; JSON escapes it, so
  // such text always takes the JSON codec.
  if (raw.length <= COMPRESS_THRESHOLD && !Object.values(params).some(hasLoneSurrogate)) return `0:${raw}`;
  try {
    return encodeCompressed(params);
  } catch {
    // Compression failed (e.g. huge input) — fall back to raw if it fits.
    return `0:${raw}`;
  }
}

/** Decode a value produced by encodeShareState. Returns null when invalid. */
export function decodeShareState(encoded: string): ShareParams | null {
  if (encoded.startsWith("0:")) return decodeRaw(encoded.slice(2));
  if (encoded.startsWith(`${SHARE_VERSION}:`)) return decodeCompressed(encoded);
  return null;
}

/* ---------- one read per arrival ---------- */

/**
 * A share link stays in the address bar after it is read, so a reload, or a
 * Back press that lands on it again, would load it over what the visitor has
 * typed since. Each arrival is remembered: by its history entry where the
 * Navigation API exists (a reload keeps the entry, a new visit gets a new one),
 * otherwise by the page's navigation type. The list lives in sessionStorage,
 * which outlives a reload but not the tab.
 */
const ARRIVALS_KEY = "sdt:share-arrivals";
const MAX_ARRIVALS = 20;
/** Links read by this document, for remounts during client-side navigation. */
const readInDocument = new WeakMap<object, Set<string>>();

type ArrivalWindow = {
  navigation?: { currentEntry?: { key?: string } | null };
  performance?: { getEntriesByType?: (type: string) => ArrayLike<{ type?: string }> };
};

/** Length plus a 32-bit FNV-1a hash: a short stand-in for a long link. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(36)}`;
}

function entryKey(): string | null {
  try {
    return (window as unknown as ArrivalWindow).navigation?.currentEntry?.key ?? null;
  } catch {
    return null;
  }
}

function pageWasReloaded(): boolean {
  try {
    const type = (window as unknown as ArrivalWindow).performance?.getEntriesByType?.("navigation")?.[0]?.type;
    return type === "reload" || type === "back_forward";
  } catch {
    return false;
  }
}

/** True the first time this arrival reads `hash`; false on a reload or a repeat read. */
function firstReadOfArrival(hash: string): boolean {
  const entry = entryKey();
  const mark = `${window.location.pathname}|${entry ?? ""}|${fingerprint(hash)}`;
  let seenHere = readInDocument.get(window);
  if (!seenHere) readInDocument.set(window, (seenHere = new Set()));
  if (seenHere.has(mark)) return false;
  seenHere.add(mark);
  let seen: string[] = [];
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(ARRIVALS_KEY) ?? "[]");
    if (Array.isArray(parsed)) seen = parsed.filter((item): item is string => typeof item === "string");
  } catch {
    /* blocked or unreadable: only this document remembers */
  }
  // With an entry key, the same mark means the same history entry.
  if (seen.includes(mark) && (entry !== null || pageWasReloaded())) return false;
  try {
    const next = [...seen.filter((item) => item !== mark), mark].slice(-MAX_ARRIVALS);
    window.sessionStorage.setItem(ARRIVALS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * Read state addressed to this page: a share link in the location hash
 * (`#s=…`), otherwise a pending handoff. Synchronous.
 *
 * A tool that keeps its fields in local storage passes `oncePerArrival`, so a
 * reload shows what the visitor has typed since instead of loading the link
 * over it. A tool that keeps nothing reads the link on every load: after a
 * reload the link is the only copy of what it showed.
 */
export function readShareParams(options: { oncePerArrival?: boolean } = {}): ShareParams | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (hash.startsWith("#s=") && (!options.oncePerArrival || firstReadOfArrival(hash))) {
    return decodeShareState(hash.slice(3));
  }
  return readHandoff();
}

/** Build the full shareable URL for the current page with these params. */
export function buildShareUrl(params: ShareParams): string {
  const encoded = encodeShareState(params);
  const total = encoded.length + 3; // "#s="
  if (total > MAX_SHARE_ENCODED_LENGTH) {
    throw new ShareUrlTooLargeError(total);
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#s=${encoded}`;
}
