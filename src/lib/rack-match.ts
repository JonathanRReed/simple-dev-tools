import { detect, type Detection } from "@/lib/detect";
import { normalizeHref } from "@/lib/site";

/**
 * Detections that are a use of the text rather than a reading of it. Any
 * short text can become a QR code, so a URL does not light the QR key.
 */
const NOT_A_READING = new Set(["url-qr"]);

/**
 * Which rack keys light up for `text`: the tools the paste slot recognised it
 * for, keyed by route without the trailing slash, each with the detection
 * that opens it. Only specific matches count. Plain text, which only gets the
 * general-purpose suggestions, lights nothing.
 */
export function rackMatches(text: string): Map<string, Detection> {
  const lit = new Map<string, Detection>();
  for (const match of detect(text).matches) {
    if (NOT_A_READING.has(match.kind)) continue;
    const route = normalizeHref(match.href);
    if (!lit.has(route)) lit.set(route, match);
  }
  return lit;
}
