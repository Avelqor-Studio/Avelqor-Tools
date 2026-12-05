// HEIC bytes → upright sRGB RGBA ready for the encoder. Pure and synchronous, so
// unit tests run it in Node with the real libheif; the Worker adds the canvas and the encoder.
import { MAX_DECODE_PIXELS, pixelCount } from "../../lib/image/limits";
import { failure, type Outcome } from "../../lib/worker/protocol";
import { colourOf, flattenOnWhite, p3ToSrgb, unpremultiply } from "./colour";
import { type Libheif, openPrimary } from "./decode";
import type { ConvertCode, HeicNote, OutputFormat } from "./logic";

export interface Pixels {
  /** Straight-alpha sRGB RGBA; opaque for JPG. */
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
  readonly width: number;
  readonly height: number;
  readonly notes: readonly HeicNote[];
}

export interface PixelOptions {
  readonly format: OutputFormat;
  /**
   * Runs once the size is known, before decoding: the Worker's canvas test. Returns the failure
   * that stops the file, or null to go on.
   */
  readonly checkCanvas?: (width: number, height: number) => ConvertCode | null;
  /** Test seam; MAX_DECODE_PIXELS otherwise. */
  readonly maxPixels?: number;
}

/**
 * The notes a file gets from its image count and colour: the colour
 * note only for spaces that are not converted (sRGB and Display P3 are), HDR its own note.
 */
export function notesFor(images: number, colour: ReturnType<typeof colourOf>): HeicNote[] {
  const notes: HeicNote[] = [];
  if (images > 1) notes.push({ kind: "multi-image", images });
  if (colour.hdr) notes.push({ kind: "may-look-different", reason: "hdr" });
  else if (colour.space === "other")
    notes.push({ kind: "may-look-different", reason: "colour-space" });
  return notes;
}

/** Decodes the primary image of `bytes` (already checked as HEIC) to pixels for `format`. */
export function toPixels(
  lib: Libheif,
  bytes: Uint8Array,
  { format, checkCanvas = () => null, maxPixels = MAX_DECODE_PIXELS }: PixelOptions,
): Outcome<Pixels, ConvertCode> {
  const opened = openPrimary(lib, bytes);
  if (!opened.ok) return opened;
  const image = opened.value;
  try {
    const { width, height } = image;
    if (pixelCount(width, height) > maxPixels)
      return failure("too-many-pixels", `${width} × ${height} is above ${maxPixels} pixels`);
    const canvas = checkCanvas(width, height);
    if (canvas) return failure(canvas, `no ${width} × ${height} canvas`);
    const decoded = image.decode();
    if (!decoded.ok) return decoded;
    const rgba = decoded.value;
    const premultiplied = image.alpha && image.premultiplied;
    // Alpha first: the P3 matrix applies to straight colour values, not premultiplied ones.
    if (format === "jpeg" && image.alpha) flattenOnWhite(rgba, premultiplied);
    else if (premultiplied) unpremultiply(rgba);
    const colour = colourOf(image.colour);
    if (colour.space === "display-p3") p3ToSrgb(rgba);
    return { ok: true, value: { rgba, width, height, notes: notesFor(image.images, colour) } };
  } finally {
    image.close();
  }
}
