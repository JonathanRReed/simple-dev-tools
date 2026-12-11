import type { Detection } from "@/lib/detect";
import { normalizeHref } from "@/lib/site";

/**
 * Detections that are a use of the text rather than a reading of it. Any
 * short text can become a QR code, so a URL does not light the QR key.
 */
const NOT_A_READING = new Set(["url-qr"]);

/**
 * Map detected matches to the rack keys they light up, keyed by normalized route.
 * Kept separate from `detect.ts` so the home page can load the detector lazily.
 */
export function rackMatchesFromDetections(matches: readonly Detection[]): Map<string, Detection> {
  const lit = new Map<string, Detection>();
  for (const match of matches) {
    if (NOT_A_READING.has(match.kind)) continue;
    const route = normalizeHref(match.href);
    if (!lit.has(route)) lit.set(route, match);
  }
  return lit;
}
