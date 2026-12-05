// Pixel limits for images decoded in the browser: the one place they
// are defined. A decoded image costs 4 bytes per pixel in each RGBA copy (decoder heap, our
// buffer, the canvas), so the limit is in pixels, not file bytes. What a browser's canvas can
// hold is not a constant: it is feature-tested before encoding (src/tools/heic-to-jpg).

/** Largest image decoded, in pixels: covers 48 MP HEIF Max (8064 × 6048 = 48,771,072). */
export const MAX_DECODE_PIXELS = 50_000_000;

/** Largest side drawn from an SVG: one canvas draw that can't be split, so kept short. */
export const SVG_MAX_SIDE = 8192;

/** Scales offered for an SVG, of its own size. */
export const SVG_SCALES = [1, 2, 3, 4] as const;

/** Most pages converted from one multi-page file (TIFF). */
export const MAX_PAGES = 100;

/**
 * After an image above this many pixels the Worker is restarted: WASM memory grows but never
 * shrinks, so a fresh Worker gives the next file back what the large one took.
 */
export const WORKER_RESTART_PIXELS = 16_000_000;

/** Width × height, or Infinity when either side is not a positive integer. */
export function pixelCount(width: number, height: number): number {
  const valid = (side: number) => Number.isInteger(side) && side > 0;
  return valid(width) && valid(height) ? width * height : Number.POSITIVE_INFINITY;
}

/** True when an image of this size may be decoded. */
export function withinDecodeLimit(width: number, height: number): boolean {
  return pixelCount(width, height) <= MAX_DECODE_PIXELS;
}
