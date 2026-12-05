// Reading a logo the user picked: PNG, JPG or WebP only, checked by
// its first bytes as well as its type, never SVG. The browser decodes it; a canvas only hands back
// its pixels (nothing is encoded by the canvas). The SVG embeds the pixels re-encoded by png.ts, so
// no metadata of the original file (camera, place, date) ends up in the download. The size in the
// file header is checked before anything is decoded, so a picture of many megapixels is refused
// instead of being allocated in full. The header reader covers only these three formats; it
// follows src/lib/image/dimensions.ts (logo-file.test.ts compares the two) without importing it,
// so the image converters' chunks stay as they are.
import type { LogoImage } from "../../lib/qr/logo";
import { rgbaPng } from "../../lib/qr/png";

export const LOGO_ACCEPT = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  "image/png",
  "image/jpeg",
  "image/webp",
];
export const LOGO_MAX_BYTES = 10 * 1024 * 1024;
/** The most pixels a logo may have before it is decoded: 25 megapixels, 100 MB as RGBA. */
const LOGO_MAX_PIXELS = 25_000_000;
/** Bytes read for the header: a JPEG's frame header follows its EXIF and ICC segments. */
const HEADER_BYTES = 512 * 1024;
/** Longest side kept for the PNG download, and for the copy embedded in the SVG. */
const PIXELS_MAX = 1024;
const EMBED_MAX = 512;

export type LogoFormat = "png" | "jpeg" | "webp";

/** The format the file's first bytes show: PNG, JPEG or WebP, else null. */
export function sniff(head: Uint8Array): LogoFormat | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (head[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** True when the file starts like a PNG, a JPEG or a WebP. */
export async function isLogoFile(file: File): Promise<boolean> {
  return sniff(new Uint8Array(await file.slice(0, 12).arrayBuffer())) !== null;
}

const be16 = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const le16 = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, i: number) => le16(b, i) | ((b[i + 2] ?? 0) << 16);
const be32 = (b: Uint8Array, i: number) => be16(b, i) * 0x10000 + be16(b, i + 2);
const tag = (b: Uint8Array, i: number) => String.fromCharCode(...b.subarray(i, i + 4));

/** Width and height from the header of a PNG, JPEG or WebP, or null when not found. */
export function logoHeaderSize(
  format: LogoFormat,
  b: Uint8Array,
): { width: number; height: number } | null {
  let width = 0;
  let height = 0;
  if (format === "png") {
    if (b.length >= 24 && tag(b, 12) === "IHDR") [width, height] = [be32(b, 16), be32(b, 20)];
  } else if (format === "webp") {
    const chunk = b.length >= 30 ? tag(b, 12) : "";
    // VP8 key frame (RFC 6386 §9.1), VP8L (RFC 9649 §3.2), VP8X canvas (RFC 9649 §2.7).
    if (chunk === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a)
      [width, height] = [le16(b, 26) & 0x3fff, le16(b, 28) & 0x3fff];
    else if (chunk === "VP8L" && b[20] === 0x2f) {
      const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = b.subarray(21, 25);
      [width, height] = [
        1 + (((b1 & 0x3f) << 8) | b0),
        1 + (((b3 & 0x0f) << 10) | (b2 << 2) | (b1 >> 6)),
      ];
    } else if (chunk === "VP8X") [width, height] = [1 + le24(b, 24), 1 + le24(b, 27)];
  } else {
    // JPEG: walk the segments to the first SOFn (C4, C8 and CC share the range but are not SOF).
    for (let i = 2; i + 4 <= b.length; ) {
      if (b[i] !== 0xff) break;
      const marker = b[i + 1] ?? 0;
      if (marker === 0xff) i++;
      else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) i += 2;
      else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (i + 9 <= b.length) [width, height] = [be16(b, i + 7), be16(b, i + 5)];
        break;
      } else i += 2 + be16(b, i + 2);
    }
  }
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Whether the picture's header size is within LOGO_MAX_PIXELS: "ok", "tooManyPixels", or
 * "unreadable" when the header holds no size (nothing is decoded then either).
 */
export async function checkLogoSize(file: File): Promise<"ok" | "tooManyPixels" | "unreadable"> {
  const head = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
  const format = sniff(head);
  const size = format ? logoHeaderSize(format, head) : null;
  if (!size) return "unreadable";
  return size.width * size.height > LOGO_MAX_PIXELS ? "tooManyPixels" : "ok";
}

function pixels(bitmap: ImageBitmap, max: number): ImageData {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no 2d context");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The decoded logo, or null when the browser cannot read the picture. */
export async function readLogo(file: File): Promise<LogoImage | null> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const full = pixels(bitmap, PIXELS_MAX);
      const small = pixels(bitmap, EMBED_MAX);
      return {
        width: full.width,
        height: full.height,
        rgba: full.data,
        dataUri: `data:image/png;base64,${base64(rgbaPng(small.data, small.width, small.height))}`,
      };
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
