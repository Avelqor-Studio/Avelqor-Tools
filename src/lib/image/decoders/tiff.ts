// The TIFF decoder hook: utif2 in the converter Worker, imported on the
// first TIFF only. One page per call; the island asks for pages 1…n−1 after page 0 reports
// the count. Each page's size is checked against the pixel limit before it is decompressed, the
// Orientation tag is applied here (UTIF ignores it), and compressions outside the tested set are
// refused rather than decoded to a blank image.
import UTIF, { type Ifd } from "utif2";
import { failure, type Outcome } from "../../worker/protocol";
import type { HookDecoded } from "../canvas";
import { MAX_DECODE_PIXELS, MAX_PAGES, withinDecodeLimit } from "../limits";
import { orient } from "../orient";
import type { ProcessCode } from "../pipeline";

/**
 * Compressions proven by the fixtures (tests/fixtures/images/converters): none, CCITT G3 and G4,
 * LZW, JPEG, Adobe and old Deflate, PackBits. Old-style JPEG (6) and camera raw schemes are not.
 */
const COMPRESSIONS: ReadonlyMap<number, string> = new Map([
  [1, "none"],
  [3, "CCITT G3"],
  [4, "CCITT G4"],
  [5, "LZW"],
  [7, "JPEG"],
  [8, "Deflate"],
  [32946, "Deflate"],
  [32773, "PackBits"],
]);

const first = (ifd: Ifd, tag: number): number | undefined => {
  const value = ifd[`t${tag}`]?.[0];
  return typeof value === "number" ? value : undefined;
};

/** Directories that are pages: they have a size and are not a reduced-size preview (tag 254). */
const isPage = (ifd: Ifd) =>
  first(ifd, 256) !== undefined &&
  first(ifd, 257) !== undefined &&
  ((first(ifd, 254) ?? 0) & 1) === 0;

/**
 * 8-bit chunky CMYK (and CMYK + alpha) to RGBA, with UTIF's own formula: UTIF's path reads
 * `window`, which a Worker doesn't have. No ICC profile is applied (stated in the content).
 */
function cmykToRgba(ifd: Ifd, data: Uint8Array, area: number): Uint8Array | null {
  const samples = first(ifd, 277) ?? 4;
  if ((first(ifd, 258) ?? 8) !== 8 || samples < 4 || (first(ifd, 284) ?? 1) !== 1) return null;
  if (data.length < area * samples) return null;
  const out = new Uint8Array(area * 4);
  for (let i = 0; i < area; i++) {
    const s = i * samples;
    const k = (255 - (data[s + 3] ?? 0)) / 255;
    out[i * 4] = Math.round((255 - (data[s] ?? 0)) * k);
    out[i * 4 + 1] = Math.round((255 - (data[s + 1] ?? 0)) * k);
    out[i * 4 + 2] = Math.round((255 - (data[s + 2] ?? 0)) * k);
    out[i * 4 + 3] = samples > 4 ? (data[s + 4] ?? 255) : 255;
  }
  return out;
}

/** The last file read, so the pages of one TIFF are read and parsed once. */
let cache: { readonly key: string; readonly buffer: ArrayBuffer; readonly ifds: Ifd[] } | null =
  null;

const keyOf = (file: Blob) =>
  file instanceof File ? `${file.name}\u0000${file.size}\u0000${file.lastModified}` : null;

async function parse(file: Blob): Promise<{ buffer: ArrayBuffer; ifds: Ifd[] } | null> {
  const key = keyOf(file);
  if (key !== null && cache?.key === key) return cache;
  const buffer = await file.arrayBuffer();
  let ifds: Ifd[];
  try {
    ifds = UTIF.decode(buffer, { parseMN: false, debug: false });
  } catch {
    return null;
  }
  cache = key === null ? null : { key, buffer, ifds };
  return { buffer, ifds };
}

/** One page of a TIFF as upright straight-alpha RGBA, with the file's page count. */
export async function decodeTiff(
  file: Blob,
  page: number,
): Promise<Outcome<HookDecoded, ProcessCode>> {
  let parsed: Awaited<ReturnType<typeof parse>>;
  try {
    parsed = await parse(file);
  } catch {
    return failure("read-failed", "the file could not be read");
  }
  if (!parsed) return failure("damaged", "unreadable TIFF directories");
  const { buffer, ifds } = parsed;
  const pages = ifds.filter(isPage);
  if (pages.length === 0) return failure("damaged", "no image in the TIFF");
  if (pages.length > MAX_PAGES) return failure("too-many-pages", `${pages.length} pages`);
  const ifd = pages[page];
  if (!ifd) return failure("damaged", `no page ${page}`);

  const width = first(ifd, 256) ?? 0;
  const height = first(ifd, 257) ?? 0;
  if (!withinDecodeLimit(width, height)) {
    return failure("too-many-pixels", `${width} × ${height} > ${MAX_DECODE_PIXELS}`);
  }
  const compression = first(ifd, 259) ?? 1;
  if (!COMPRESSIONS.has(compression)) {
    return failure("unsupported-variant", `TIFF compression ${compression}`);
  }

  let rgba: Uint8Array | null;
  try {
    UTIF.decodeImage(buffer, ifd, ifds);
    if (!ifd.data || ifd.data.length === 0) return failure("damaged", "no pixel data");
    rgba = first(ifd, 262) === 5 ? cmykToRgba(ifd, ifd.data, width * height) : UTIF.toRGBA8(ifd);
    if (!rgba) return failure("unsupported-variant", "TIFF CMYK layout");
  } catch {
    return failure("unsupported-variant", "TIFF pixel layout");
  } finally {
    // The decoded strips are no longer needed once converted to RGBA.
    delete ifd.data;
  }
  if (rgba.length !== width * height * 4) return failure("damaged", "short pixel data");
  const stored = {
    data: new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.length),
    width,
    height,
  };
  return { ok: true, value: { pixels: orient(stored, first(ifd, 274) ?? 1), pages: pages.length } };
}
