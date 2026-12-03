/**
 * How long the Markdown preview waits after the last keystroke. Parsing and
 * sanitizing run on the main thread and take about 1 ms per KB, so a large
 * document waits longer: typing then runs ahead of the preview instead of
 * freezing on every key. 200 ms for ordinary documents, about 1.2 s at 1 MB.
 */
export function markdownRenderDelay(length: number): number {
  return 200 + Math.min(1800, Math.floor(length / 1024));
}
