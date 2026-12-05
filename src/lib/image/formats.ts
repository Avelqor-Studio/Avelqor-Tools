// The image formats the image tools read and write: one
// row per format, so a converter adds a format by adding a row. How a row is decoded:
// - `native`: the browser's own `createImageBitmap` (JPG, PNG, WebP, GIF's first frame, BMP, and
//   AVIF where the browser decodes it, detect.ts);
// - `hook`: a decoder keyed by format, loaded on first use (TIFF);
// - `page`: on the page only, because Workers can't decode it (SVG);
// - `none`: never read.
// How it is written: `canvas` (feature-tested before it is offered, detect.ts), `hook` (an encoder
// keyed by format: ICO) or `none` (input only).
// HEIC is recognized only to refuse it: no HEVC decoder ships, not even the
// browser's own.
import { isHeic } from "./metadata/strip";

export type FormatId = "jpeg" | "png" | "webp" | "gif" | "bmp" | "avif" | "tiff" | "svg" | "ico";

/** The formats the canvas writes (each feature-tested before it is offered, detect.ts). */
export type CanvasFormat = "jpeg" | "png" | "webp";

export const isCanvasFormat = (format: FormatId): format is CanvasFormat =>
  FORMATS[format].encode === "canvas";

/** The formats a tool may write: the canvas formats and ICO, written by an encoder hook. */
export type OutputFormat = CanvasFormat | "ico";

export interface ImageFormat {
  readonly id: FormatId;
  readonly mime: string;
  /** Extension of output files, without the dot. */
  readonly extension: string;
  /** Can hold transparency; JPG output fills it white. */
  readonly alpha: boolean;
  readonly decode: "native" | "hook" | "page" | "none";
  readonly encode: "canvas" | "hook" | "none";
  /** Lossy encoders take a quality (0–1). Meaningful only where `encode` is not `none`. */
  readonly lossy: boolean;
  /** True when `head` (the file's first bytes) starts with this format's signature. */
  readonly matches: (head: Uint8Array) => boolean;
}

const ascii = (head: Uint8Array, offset: number, text: string) =>
  [...text].every((char, i) => head[offset + i] === char.charCodeAt(0));

const le32 = (b: Uint8Array, i: number) =>
  ((b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16) | ((b[i + 3] ?? 0) << 24)) >>> 0;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** BMP's DIB header sizes: CORE, INFO, V2, V3, OS/2 2.x, V4, V5. */
const DIB_HEADER_SIZES = new Set([12, 40, 52, 56, 64, 108, 124]);

const MAX_BRANDS = 64;

/** The major and compatible brands of an ISO-BMFF `ftyp` box at the start, or null. */
export function ftypBrands(head: Uint8Array): readonly string[] | null {
  if (head.length < 16 || !ascii(head, 4, "ftyp")) return null;
  const size =
    (((head[0] ?? 0) << 24) | ((head[1] ?? 0) << 16) | ((head[2] ?? 0) << 8) | (head[3] ?? 0)) >>>
    0;
  if (size < 16 || size > head.length) return null;
  const brand = (at: number) => String.fromCharCode(...head.subarray(at, at + 4));
  const brands = [brand(8)];
  for (let at = 16; at + 4 <= size && brands.length <= MAX_BRANDS; at += 4) brands.push(brand(at));
  return brands;
}

const AVIF_BRANDS = new Set(["avif", "avis"]);
const STRUCTURAL_BRANDS = new Set(["mif1", "msf1", "miaf"]);

/** An AVIF image or image sequence: an AVIF major brand, or a structural one listing an AVIF brand. */
function isAvif(head: Uint8Array): boolean {
  const brands = ftypBrands(head);
  if (!brands) return false;
  const [major = ""] = brands;
  return (
    AVIF_BRANDS.has(major) ||
    (STRUCTURAL_BRANDS.has(major) && brands.slice(1).some((brand) => AVIF_BRANDS.has(brand)))
  );
}

const SVG_SCAN = 4096;

/**
 * An SVG document by its text: `<svg` after an optional UTF-8 BOM, whitespace, XML declaration,
 * comments and doctype. Gzipped SVG (`.svgz`) and UTF-16 files are not SVG here.
 */
export function isSvgText(head: Uint8Array): boolean {
  const start = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
  // Latin-1 keeps every byte one character, so offsets stay byte offsets; only ASCII is matched.
  const text = String.fromCharCode(...head.subarray(start, start + SVG_SCAN));
  let i = 0;
  for (;;) {
    while (i < text.length && /\s/.test(text.charAt(i))) i++;
    const rest = text.slice(i, i + 9);
    if (rest.startsWith("<?xml")) i = after(text, "?>", i);
    else if (rest.startsWith("<!--")) i = after(text, "-->", i);
    else if (rest.toUpperCase().startsWith("<!DOCTYPE")) i = afterDoctype(text, i);
    else return /^<svg[\s/>]/.test(text.slice(i, i + 5));
    if (i < 0) return false;
  }
}

/** The index after `end` found from `from`, or −1. */
function after(text: string, end: string, from: number): number {
  const at = text.indexOf(end, from);
  return at < 0 ? -1 : at + end.length;
}

/** The index after a doctype, skipping an internal subset in brackets, or −1. */
function afterDoctype(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const char = text.charAt(i);
    if (char === "[") depth++;
    else if (char === "]") depth--;
    else if (char === ">" && depth <= 0) return i + 1;
  }
  return -1;
}

export const FORMATS: Readonly<Record<FormatId, ImageFormat>> = {
  jpeg: {
    id: "jpeg",
    mime: "image/jpeg",
    extension: "jpg",
    alpha: false,
    decode: "native",
    encode: "canvas",
    lossy: true,
    matches: (head) => head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff,
  },
  png: {
    id: "png",
    mime: "image/png",
    extension: "png",
    alpha: true,
    decode: "native",
    encode: "canvas",
    lossy: false,
    matches: (head) => PNG_SIGNATURE.every((byte, i) => head[i] === byte),
  },
  webp: {
    id: "webp",
    mime: "image/webp",
    extension: "webp",
    alpha: true,
    decode: "native",
    encode: "canvas",
    lossy: true,
    matches: (head) => ascii(head, 0, "RIFF") && ascii(head, 8, "WEBP"),
  },
  gif: {
    id: "gif",
    mime: "image/gif",
    extension: "gif",
    alpha: true,
    decode: "native",
    encode: "none",
    lossy: false,
    matches: (head) => ascii(head, 0, "GIF87a") || ascii(head, 0, "GIF89a"),
  },
  bmp: {
    id: "bmp",
    mime: "image/bmp",
    extension: "bmp",
    alpha: true,
    decode: "native",
    encode: "none",
    lossy: false,
    matches: (head) => ascii(head, 0, "BM") && DIB_HEADER_SIZES.has(le32(head, 14)),
  },
  avif: {
    id: "avif",
    mime: "image/avif",
    extension: "avif",
    alpha: true,
    decode: "native",
    encode: "none",
    lossy: true,
    matches: isAvif,
  },
  tiff: {
    id: "tiff",
    mime: "image/tiff",
    extension: "tiff",
    alpha: true,
    decode: "hook",
    encode: "none",
    lossy: false,
    // Classic TIFF in either byte order; BigTIFF (43) is not taken.
    matches: (head) =>
      (ascii(head, 0, "II") && head[2] === 42 && head[3] === 0) ||
      (ascii(head, 0, "MM") && head[2] === 0 && head[3] === 42),
  },
  svg: {
    id: "svg",
    mime: "image/svg+xml",
    extension: "svg",
    alpha: true,
    decode: "page",
    encode: "none",
    lossy: false,
    matches: isSvgText,
  },
  ico: {
    id: "ico",
    mime: "image/x-icon",
    extension: "ico",
    alpha: true,
    decode: "none",
    encode: "hook",
    lossy: false,
    // Reserved 0, type 1 (icon), at least one image.
    matches: (head) =>
      head[0] === 0 &&
      head[1] === 0 &&
      head[2] === 1 &&
      head[3] === 0 &&
      ((head[4] ?? 0) | (head[5] ?? 0)) !== 0,
  },
};

const FORMAT_IDS = Object.keys(FORMATS) as FormatId[];

/** Bytes read to recognize a file: an `ftyp` box with isHeic's brands fits. */
export const HEAD_BYTES = 4096;

/** What a file is by its first bytes (never its name or MIME type). */
export function sniffImage(head: Uint8Array): FormatId | "heic" | null {
  for (const id of FORMAT_IDS) if (FORMATS[id].matches(head)) return id;
  return isHeic(head) ? "heic" : null;
}
