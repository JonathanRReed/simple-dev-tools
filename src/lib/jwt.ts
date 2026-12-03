import { base64urlToBytes } from "./base64";
import { findInexactJsonNumbers, formatJsonExact, parseJsonExact } from "./exact-number";

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Accept a token copied from an Authorization header, with its `Bearer ` prefix. */
export function stripBearer(text: string): string {
  return text.trim().replace(/^bearer\s+/i, "").trim();
}

export type DecodedJwtPart =
  | { ok: true; value: unknown; text: string }
  | { ok: false; error: string };

const BASE64URL_CHAR = /[A-Za-z0-9_\-=]/;

/** Whether this browser can write a number exactly as written (JSON.rawJSON). */
const canWriteExactJson = () => typeof (JSON as { rawJSON?: unknown }).rawJSON === "function";

/**
 * Decode one JWT segment. The bytes must be valid UTF-8 JSON. `text` is the JSON
 * pretty-printed with every number kept as written, so a 64-bit claim is shown exactly.
 */
export function decodeJwtPart(part: string): DecodedJwtPart {
  for (let i = 0; i < part.length; i++) {
    if (!BASE64URL_CHAR.test(part[i])) {
      return { ok: false, error: `${JSON.stringify(part[i])} at position ${i + 1} isn't a base64url character.` };
    }
  }
  let bytes: Uint8Array;
  try {
    bytes = base64urlToBytes(part);
  } catch {
    return { ok: false, error: "It isn't valid base64url. The length is off." };
  }
  let json: string;
  try {
    json = utf8.decode(bytes);
  } catch {
    return { ok: false, error: "It decodes to bytes that aren't valid UTF-8 text." };
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (e) {
    return { ok: false, error: `It decodes to text that isn't JSON (${e instanceof Error ? e.message : String(e)}).` };
  }
  let text = JSON.stringify(value, null, 2);
  if (canWriteExactJson()) {
    try {
      text = formatJsonExact(json);
    } catch {
      /* keep the plain rendering */
    }
  } else if (findInexactJsonNumbers(json).length > 0) {
    // Re-printing would round a number, so show the JSON as it arrived.
    text = json;
  }
  return { ok: true, value, text };
}

/** Parse JSON to write back out, keeping every number exact or refusing to round one. */
function parseKeepingNumbers(text: string): unknown {
  const inexact = findInexactJsonNumbers(text);
  if (inexact.length === 0) return JSON.parse(text);
  if (canWriteExactJson()) return parseJsonExact(text);
  throw new Error(`The JSON has a number JavaScript can't hold exactly: ${inexact[0]}. This browser would round it when signing, so quote it as a string.`);
}

function withMembers(value: unknown, members: Record<string, unknown>): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("It must be a JSON object.");
  return { ...(value as Record<string, unknown>), ...members };
}

/**
 * Compact JSON for signing, with every number kept as written, and `members` set on
 * top (the header's alg). Refuses a number it would have to round when this browser
 * cannot write exact numbers.
 */
export function serializeJwtJson(text: string, members?: Record<string, unknown>): string {
  const value = parseKeepingNumbers(text);
  return JSON.stringify(members ? withMembers(value, members) : value);
}

/** The JSON object with `key` set to `value`, pretty-printed, every other number kept as written. */
export function setJwtJsonMember(text: string, key: string, value: unknown): string {
  return JSON.stringify(withMembers(parseKeepingNumbers(text), { [key]: value }), null, 2);
}

const isNumericDate = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export type ClaimTimeStatus = { label: string; tone: "bad" | "warn" | "muted" };

/** Time-only status of exp/nbf. A claim that is present but not a number is invalid. */
export function claimTimeStatus(payload: Record<string, unknown>, nowSec: number | null): ClaimTimeStatus {
  const badExp = "exp" in payload && !isNumericDate(payload.exp);
  const badNbf = "nbf" in payload && !isNumericDate(payload.nbf);
  if (badExp || badNbf) {
    return { label: `Invalid ${badExp && badNbf ? "exp and nbf" : badExp ? "exp" : "nbf"}`, tone: "bad" };
  }
  if (nowSec === null) return { label: "Time check pending", tone: "muted" };
  if (isNumericDate(payload.exp) && nowSec > payload.exp) return { label: "Expired", tone: "bad" };
  if (isNumericDate(payload.nbf) && nowSec < payload.nbf) return { label: "Not yet valid", tone: "warn" };
  return { label: "Within validity window", tone: "muted" };
}
