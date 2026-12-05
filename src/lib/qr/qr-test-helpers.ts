/// <reference types="node" />
// Test helpers of the QR tests: a PNG reader written to the PNG specification, independent of
// png.ts (every chunk's CRC, all five row filters, 1-, 4- and 8-bit indexed, RGB and RGBA), and the
// jsQR decoder, a dev dependency that never ships. A test passes only if the file itself scans.
import { crc32, inflateSync } from "node:zlib";
import jsQR from "jsqr";
import { expect } from "vitest";

export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  readonly bitDepth: number;
  readonly colorType: number;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Reads a PNG file back to RGBA pixels. */
export function decodePng(bytes: Uint8Array): Pixels {
  const buf = Buffer.from(bytes);
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  const chunks = new Map<string, Buffer>();
  for (let at = 8; at < buf.length; ) {
    const length = buf.readUInt32BE(at);
    const type = buf.subarray(at + 4, at + 8).toString("latin1");
    const data = buf.subarray(at + 8, at + 8 + length);
    expect(buf.readUInt32BE(at + 8 + length), `${type} CRC`).toBe(
      crc32(buf.subarray(at + 4, at + 8 + length)),
    );
    chunks.set(type, Buffer.concat([chunks.get(type) ?? Buffer.alloc(0), data]));
    at += 12 + length;
  }
  const header = chunks.get("IHDR") ?? Buffer.alloc(13);
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const bitDepth = header[8] ?? 0;
  const colorType = header[9] ?? 0;
  expect([header[10], header[11], header[12]]).toEqual([0, 0, 0]);
  const channels = colorType === 2 ? 3 : colorType === 6 ? 4 : 1;
  const bitsPerPixel = channels * bitDepth;
  const rowBytes = Math.ceil((width * bitsPerPixel) / 8);
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const raw = inflateSync(chunks.get("IDAT") ?? Buffer.alloc(0));
  expect(raw.length).toBe(height * (rowBytes + 1));
  const palette = chunks.get("PLTE");
  const data = new Uint8ClampedArray(width * height * 4);
  let previous = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)] ?? 0;
    if (filter > 4) throw new Error(`row ${y}: filter ${filter}`);
    const line = new Uint8Array(raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1)));
    for (let i = 0; i < rowBytes; i++) {
      const a = i >= bpp ? (line[i - bpp] ?? 0) : 0;
      const b = previous[i] ?? 0;
      const c = i >= bpp ? (previous[i - bpp] ?? 0) : 0;
      const add =
        filter === 1
          ? a
          : filter === 2
            ? b
            : filter === 3
              ? (a + b) >> 1
              : filter === 4
                ? paeth(a, b, c)
                : 0;
      line[i] = ((line[i] ?? 0) + add) & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (colorType === 3) {
        const bit = x * bitDepth;
        const index = ((line[bit >> 3] ?? 0) >> (8 - bitDepth - (bit & 7))) & ((1 << bitDepth) - 1);
        if (index * 3 + 2 >= (palette?.length ?? 0)) throw new Error(`palette index ${index}`);
        data[at] = palette?.[index * 3] ?? 0;
        data[at + 1] = palette?.[index * 3 + 1] ?? 0;
        data[at + 2] = palette?.[index * 3 + 2] ?? 0;
        data[at + 3] = 255;
      } else {
        data[at] = line[x * channels] ?? 0;
        data[at + 1] = line[x * channels + 1] ?? 0;
        data[at + 2] = line[x * channels + 2] ?? 0;
        data[at + 3] = channels === 4 ? (line[x * channels + 3] ?? 0) : 255;
      }
    }
    previous = line;
  }
  return { width, height, data, bitDepth, colorType };
}

/** The text jsQR reads from the pixels, or null. */
export function decode(pixels: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}): string | null {
  return jsQR(pixels.data, pixels.width, pixels.height)?.data ?? null;
}

/** The RGB of a pixel. */
export const pixelAt = (pixels: Pixels, x: number, y: number): [number, number, number] => {
  const at = (y * pixels.width + x) * 4;
  return [pixels.data[at] ?? 0, pixels.data[at + 1] ?? 0, pixels.data[at + 2] ?? 0];
};

/** A logo that is hard on a decoder: opaque, random colored noise with a transparent border. */
export function noiseLogo(width: number, height: number, seed = 1) {
  let state = seed;
  const random = () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const edge = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
      rgba[at] = random() * 255;
      rgba[at + 1] = random() * 255;
      rgba[at + 2] = random() * 255;
      rgba[at + 3] = edge ? 0 : 255;
    }
  }
  return { width, height, rgba, dataUri: "data:image/png;base64," };
}
