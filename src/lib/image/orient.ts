// Turns stored pixels upright from an EXIF/TIFF Orientation value (1–8), for decoders that don't
// apply it themselves (UTIF). The browser applies it for formats it decodes
// (`imageOrientation: "from-image"`).
import type { Pixels } from "./pixels";

/**
 * The upright image of `pixels` stored with `orientation`; 1 or an unknown value returns them as
 * they are. 5–8 swap width and height.
 */
export function orient(pixels: Pixels, orientation: number): Pixels {
  if (!Number.isInteger(orientation) || orientation < 2 || orientation > 8) return pixels;
  const { width: w, height: h, data } = pixels;
  const swap = orientation >= 5;
  const width = swap ? h : w;
  const height = swap ? w : h;
  // The stored pixel shown at upright (x, y).
  const source: (x: number, y: number) => number = [
    (x: number, y: number) => y * w + x,
    (x: number, y: number) => y * w + (w - 1 - x), // 2: mirrored
    (x: number, y: number) => (h - 1 - y) * w + (w - 1 - x), // 3: rotated 180°
    (x: number, y: number) => (h - 1 - y) * w + x, // 4: flipped
    (x: number, y: number) => x * w + y, // 5: transposed
    (x: number, y: number) => (h - 1 - x) * w + y, // 6: stored 90° anticlockwise
    (x: number, y: number) => (h - 1 - x) * w + (w - 1 - y), // 7: transversed
    (x: number, y: number) => x * w + (w - 1 - y), // 8: stored 90° clockwise
  ][orientation - 1] as (x: number, y: number) => number;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = source(x, y) * 4;
      out.set(data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { data: out, width, height };
}
