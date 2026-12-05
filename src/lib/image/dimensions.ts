// Image size from the file header, before anything is decoded: the size
// guard refuses a 100-megapixel file without the browser allocating it. Orientation is ignored:
// a rotated image has the same pixel count. Null when the header is not in the bytes given or is
// malformed; the guard then runs again on the decoded size.
import type { FormatId } from "./formats";

export interface HeaderSize {
  readonly width: number;
  readonly height: number;
}

/**
 * Bytes read for the header: JPEG's SOF follows the APP segments (EXIF is at most 64 KiB, an ICC
 * profile a few hundred KiB at most in practice); PNG, WebP, GIF and BMP need the first 30 bytes;
 * AVIF's `meta` box and TIFF's first directory usually sit near the start.
 */
export const HEADER_BYTES = 512 * 1024;

const be16 = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const le16 = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, i: number) => le16(b, i) | ((b[i + 2] ?? 0) << 16);
const be32 = (b: Uint8Array, i: number) => be16(b, i) * 0x10000 + be16(b, i + 2);
const le32 = (b: Uint8Array, i: number) => le16(b, i) + le16(b, i + 2) * 0x10000;
const fourCC = (b: Uint8Array, i: number) => String.fromCharCode(...b.subarray(i, i + 4));

const size = (width: number, height: number): HeaderSize | null =>
  width > 0 && height > 0 ? { width, height } : null;

/** SOF0–SOF15 carry the frame size; C4 (DHT), C8 (JPG) and CC (DAC) share the range. */
const isSof = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

function jpegSize(b: Uint8Array): HeaderSize | null {
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    if (marker === 0xff) {
      i++; // fill byte
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2; // TEM, RSTn, SOI: no length
    } else if (isSof(marker)) {
      return i + 9 <= b.length ? size(be16(b, i + 7), be16(b, i + 5)) : null;
    } else {
      i += 2 + be16(b, i + 2);
    }
  }
  return null;
}

function pngSize(b: Uint8Array): HeaderSize | null {
  if (b.length < 24 || fourCC(b, 12) !== "IHDR") return null;
  return size(be32(b, 16), be32(b, 20));
}

function webpSize(b: Uint8Array): HeaderSize | null {
  if (b.length < 30) return null;
  switch (fourCC(b, 12)) {
    case "VP8 ":
      // Key frame start code 9d 01 2a, then 14-bit width and height (RFC 6386 §9.1).
      if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
      return size(le16(b, 26) & 0x3fff, le16(b, 28) & 0x3fff);
    case "VP8L": {
      // Signature 0x2f, then width − 1 and height − 1 in 14 bits each (RFC 9649 §3.2).
      if (b[20] !== 0x2f) return null;
      const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = b.subarray(21, 25);
      return size(1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | (b1 >> 6)));
    }
    case "VP8X":
      // Canvas width − 1 and height − 1, 24 bits each (RFC 9649 §2.7).
      return size(1 + le24(b, 24), 1 + le24(b, 27));
    default:
      return null;
  }
}

function gifSize(b: Uint8Array): HeaderSize | null {
  // Logical screen descriptor after the 6-byte signature (GIF89a §18). Frames are clipped to it.
  return b.length < 10 ? null : size(le16(b, 6), le16(b, 8));
}

function bmpSize(b: Uint8Array): HeaderSize | null {
  if (b.length < 26) return null;
  // BITMAPCOREHEADER: 16-bit sides; every later header: signed 32-bit sides, a negative height
  // meaning top-down rows.
  if (le32(b, 14) === 12) return size(le16(b, 18), le16(b, 20));
  return size(Math.abs(le32(b, 18) | 0), Math.abs(le32(b, 22) | 0));
}

/** ISO-BMFF boxes from `start` to `end`: type and the range of the payload. */
function* boxes(b: Uint8Array, start: number, end: number) {
  let i = start;
  while (i + 8 <= end) {
    let length = be32(b, i);
    let header = 8;
    if (length === 1) {
      if (i + 16 > end) return;
      length = be32(b, i + 8) * 0x1_0000_0000 + be32(b, i + 12);
      header = 16;
    } else if (length === 0) {
      length = end - i;
    }
    if (length < header) return;
    yield { type: fourCC(b, i + 4), from: i + header, to: Math.min(i + length, end) };
    i += length;
  }
}

/**
 * AVIF: the largest `ispe` (image spatial extent) in `meta/iprp/ipco`. A grid image lists its
 * tiles too and the alpha plane repeats the size, so the largest one bounds the decoded image.
 */
function avifSize(b: Uint8Array): HeaderSize | null {
  const child = (from: number, to: number, type: string) => {
    for (const box of boxes(b, from, to)) if (box.type === type) return box;
    return null;
  };
  const meta = child(0, b.length, "meta");
  // `meta` is a full box: 4 bytes of version and flags before its children.
  const iprp = meta && child(meta.from + 4, meta.to, "iprp");
  const ipco = iprp && child(iprp.from, iprp.to, "ipco");
  if (!ipco) return null;
  let best: HeaderSize | null = null;
  for (const box of boxes(b, ipco.from, ipco.to)) {
    if (box.type !== "ispe" || box.to - box.from < 12) continue;
    const found = size(be32(b, box.from + 4), be32(b, box.from + 8));
    if (found && (!best || found.width * found.height > best.width * best.height)) best = found;
  }
  return best;
}

/**
 * TIFF: ImageWidth (256) and ImageLength (257) of the directory at `ifd` (default: the first),
 * when it is in `b`. The TIFF decoder checks every page's directory the same way.
 */
export function tiffSize(b: Uint8Array, ifd?: number): HeaderSize | null {
  if (b.length < 8) return null;
  const little = b[0] === 0x49;
  const u16 = little ? le16 : be16;
  const u32 = little ? le32 : be32;
  const at = ifd ?? u32(b, 4);
  if (at < 8 || at + 2 > b.length) return null;
  const count = u16(b, at);
  let width = 0;
  let height = 0;
  for (let n = 0; n < count; n++) {
    const entry = at + 2 + n * 12;
    if (entry + 12 > b.length) return null;
    const tag = u16(b, entry);
    if (tag !== 256 && tag !== 257) continue;
    // SHORT (3) or LONG (4), one value, stored in the entry's value field.
    const type = u16(b, entry + 2);
    const value = type === 3 ? u16(b, entry + 8) : type === 4 ? u32(b, entry + 8) : 0;
    if (tag === 256) width = value;
    else height = value;
  }
  return size(width, height);
}

/**
 * The stored width and height of a file of `format`, read from its first bytes. SVG's size is in
 * its markup (svg.ts); ICO is never read.
 */
export function headerSize(format: FormatId, head: Uint8Array): HeaderSize | null {
  switch (format) {
    case "jpeg":
      return jpegSize(head);
    case "png":
      return pngSize(head);
    case "webp":
      return webpSize(head);
    case "gif":
      return gifSize(head);
    case "bmp":
      return bmpSize(head);
    case "avif":
      return avifSize(head);
    case "tiff":
      return tiffSize(head);
    default:
      return null;
  }
}
