import { detect, type Detection } from "@/lib/detect";
import { rackMatchesFromDetections } from "@/lib/rack-lit";

export { rackMatchesFromDetections };

/**
 * Which rack keys light up for `text`: the tools the paste slot recognised it
 * for, keyed by route without the trailing slash, each with the detection
 * that opens it. Only specific matches count. Plain text, which only gets the
 * general-purpose suggestions, lights nothing.
 */
export function rackMatches(text: string): Map<string, Detection> {
  return rackMatchesFromDetections(detect(text).matches);
}
