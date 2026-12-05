// The ICO encoder hook: the image centered on a transparent square,
// resized to each chosen size with the Worker's resizer (pica), each size written as a 32-bit PNG
// through the canvas and packed into one ICO. PNG entries only: Windows Vista and later and every
// browser read them, and they are the smallest. The largest size is drawn from the original and
// each smaller one from that, so one full-size copy is in memory at a time.
import { failure, type Outcome } from "../worker/protocol";
import type { EncoderHook, ImageEnv, ImageNote } from "./pipeline";
import type { Pixels } from "./pixels";

/** The sizes an ICO may hold, in px (one side of the square). */
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;

export type IcoSize = (typeof ICO_SIZES)[number];

/** Browser tabs and Windows Explorer's small and medium icons. */
export const DEFAULT_ICO_SIZES: readonly IcoSize[] = [16, 32, 48];

/** `pixels` centered on a transparent square as wide as its longer side; a square is returned as is. */
export function padToSquare(pixels: Pixels): Pixels {
  const { width, height, data } = pixels;
  if (width === height) return pixels;
  const side = Math.max(width, height);
  const out = new Uint8ClampedArray(side * side * 4);
  const left = Math.floor((side - width) / 2);
  const top = Math.floor((side - height) / 2);
  for (let y = 0; y < height; y++) {
    out.set(data.subarray(y * width * 4, (y + 1) * width * 4), ((top + y) * side + left) * 4);
  }
  return { data: out, width: side, height: side };
}

/** One ICO entry: its side in px and its PNG bytes. */
export interface IcoEntry {
  readonly size: number;
  readonly png: Uint8Array;
}

const HEADER = 6;
const ENTRY = 16;

/** An ICO file holding `entries` (sorted by size) as PNG images (ICONDIR, ICONDIRENTRY). */
export function packIco(entries: readonly IcoEntry[]): Uint8Array<ArrayBuffer> {
  const sorted = entries.toSorted((a, b) => a.size - b.size);
  const total = sorted.reduce(
    (sum, entry) => sum + entry.png.length,
    HEADER + ENTRY * sorted.length,
  );
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true); // type 1: icon
  view.setUint16(4, sorted.length, true);
  let offset = HEADER + ENTRY * sorted.length;
  sorted.forEach(({ size, png }, i) => {
    const at = HEADER + ENTRY * i;
    out[at] = size >= 256 ? 0 : size; // 0 means 256
    out[at + 1] = size >= 256 ? 0 : size;
    view.setUint16(at + 4, 1, true); // color planes
    view.setUint16(at + 6, 32, true); // bits per pixel
    view.setUint32(at + 8, png.length, true);
    view.setUint32(at + 12, offset, true);
    out.set(png, offset);
    offset += png.length;
  });
  return out;
}

/** The entries of an ICO file, as packIco writes them; null when the directory is invalid. */
export function readIco(bytes: Uint8Array): IcoEntry[] | null {
  if (bytes.length < HEADER) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0, true) !== 0 || view.getUint16(2, true) !== 1) return null;
  const count = view.getUint16(4, true);
  if (count === 0 || bytes.length < HEADER + ENTRY * count) return null;
  const entries: IcoEntry[] = [];
  for (let i = 0; i < count; i++) {
    const at = HEADER + ENTRY * i;
    const length = view.getUint32(at + 8, true);
    const offset = view.getUint32(at + 12, true);
    if (offset + length > bytes.length) return null;
    entries.push({ size: bytes[at] || 256, png: bytes.subarray(offset, offset + length) });
  }
  return entries;
}

/** The ICO sizes of a job's params, valid and unique; the defaults when it names none. */
export function icoSizesOf(params: { readonly icoSizes?: readonly number[] }): IcoSize[] {
  const chosen = ICO_SIZES.filter((size) => params.icoSizes?.includes(size));
  return chosen.length > 0 ? chosen : [...DEFAULT_ICO_SIZES];
}

const copy = (pixels: Pixels): Pixels => ({ ...pixels, data: pixels.data.slice() });

async function resized(
  env: ImageEnv,
  from: Pixels,
  size: number,
  signal: AbortSignal,
): Promise<Pixels> {
  if (from.width === size) return from;
  // A copy: the page fallback transfers the buffer to the Worker for each resize.
  return env.resize(copy(from), { width: size, height: size }, signal);
}

/** The ICO encoder hook: every chosen size from `pixels`, packed. */
export const encodeIco: EncoderHook<{ readonly icoSizes?: readonly number[] }> = async (
  pixels,
  params,
  env,
  signal,
) => {
  const sizes = icoSizesOf(params).toSorted((a, b) => b - a);
  const notes: ImageNote[] = [];
  if (pixels.width !== pixels.height) notes.push("padded");
  const square = padToSquare(pixels);
  const largest = sizes[0] ?? 256;
  if (largest > square.width) notes.push("upscaled");
  const top = await resized(env, square, largest, signal);
  const entries: IcoEntry[] = [];
  for (const size of sizes) {
    const image = size === largest ? top : await resized(env, top, size, signal);
    const encoded: Outcome<Blob, never> | Awaited<ReturnType<ImageEnv["encode"]>> =
      await env.encode(image, "png", 1);
    if (!encoded.ok) return encoded;
    entries.push({ size, png: new Uint8Array(await encoded.value.arrayBuffer()) });
    if (signal.aborted) return failure("cancelled", "");
  }
  return {
    ok: true,
    value: {
      blob: new Blob([packIco(entries)], { type: "image/x-icon" }),
      size: { width: largest, height: largest },
      entries: sizes.toSorted((a, b) => a - b),
      notes,
    },
  };
};
