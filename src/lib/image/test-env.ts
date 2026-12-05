// A fake ImageEnv for unit tests (no canvas in Node): files are recognized by their real first
// bytes, "decoded" to a solid image of the given size, and "encoded" to a Blob of the right type.
import { FORMATS, type FormatId } from "./formats";
import type { ImageEnv, ProcessCode } from "./pipeline";
import type { Pixels, Rect, Size } from "./pixels";

/** First bytes of a PNG of this size: signature and IHDR (headerSize reads them). */
export function pngHead(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

/** First bytes of a JPEG: SOI, then SOF0 with this size. */
export function jpegHead(width: number, height: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0,
    17,
    8,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    3,
  ]);
}

/** First bytes of a lossless WebP (VP8L) of this size. */
export function webpHead(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(30);
  bytes.set([
    ...new TextEncoder().encode("RIFF"),
    0,
    0,
    0,
    0,
    ...new TextEncoder().encode("WEBPVP8L"),
  ]);
  bytes[20] = 0x2f;
  const w = width - 1;
  const h = height - 1;
  bytes[21] = w & 0xff;
  bytes[22] = ((w >> 8) & 0x3f) | ((h & 0x03) << 6);
  bytes[23] = (h >> 2) & 0xff;
  bytes[24] = (h >> 10) & 0x0f;
  return bytes;
}

export interface FakeEnvOptions {
  /** The decoded (upright) size; null makes decoding fail. */
  readonly decoded: Size | null;
  /** Alpha of every decoded pixel. */
  readonly alpha?: number;
  readonly encodes?: readonly FormatId[];
  readonly resize?: ImageEnv["resize"];
  readonly encodeFailure?: ProcessCode;
}

export interface FakeEnv extends ImageEnv {
  readonly reads: Rect[];
  readonly resizes: Size[];
  readonly encoded: { format: FormatId; quality: number; pixels: Pixels }[];
}

/** Solid mid-grey pixels of this size. */
function solid(size: Size, alpha = 255): Pixels {
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([128, 128, 128, alpha], i);
  return { data, ...size };
}

const nearest: ImageEnv["resize"] = async (pixels, to) => {
  const out = solid(to);
  for (let y = 0; y < to.height; y++) {
    for (let x = 0; x < to.width; x++) {
      const sx = Math.min(pixels.width - 1, Math.floor((x * pixels.width) / to.width));
      const sy = Math.min(pixels.height - 1, Math.floor((y * pixels.height) / to.height));
      const from = (sy * pixels.width + sx) * 4;
      out.data.set(pixels.data.subarray(from, from + 4), (y * to.width + x) * 4);
    }
  }
  return out;
};

export function fakeEnv(options: FakeEnvOptions): FakeEnv {
  const { decoded, alpha = 255, encodes = ["jpeg", "png", "webp"] } = options;
  const resize = options.resize ?? nearest;
  const env: FakeEnv = {
    reads: [],
    resizes: [],
    encoded: [],
    async decode() {
      if (!decoded) return { ok: false, code: "damaged", detail: "fake" };
      return {
        ok: true,
        value: {
          ...decoded,
          pages: 1,
          async read(area) {
            env.reads.push(area);
            return { ok: true, value: solid(area, alpha) };
          },
          close() {},
        },
      };
    },
    canEncode: async (format) => encodes.includes(format),
    wrap(bitmap) {
      return {
        width: bitmap.width,
        height: bitmap.height,
        pages: 1,
        async read(area) {
          env.reads.push(area);
          return { ok: true, value: solid(area, alpha) };
        },
        close: () => bitmap.close(),
      };
    },
    async resize(pixels, to, signal) {
      env.resizes.push({ width: to.width, height: to.height });
      return resize(pixels, to, signal);
    },
    async encode(pixels, format, quality) {
      if (options.encodeFailure) {
        return { ok: false, code: options.encodeFailure, detail: "fake" };
      }
      env.encoded.push({ format, quality, pixels });
      return { ok: true, value: new Blob([new Uint8Array(8)], { type: FORMATS[format].mime }) };
    },
  };
  return env;
}
