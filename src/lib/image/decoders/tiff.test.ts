/// <reference types="node" />
import { readFileSync } from "node:fs";
// The real pako, by a path the `pako` alias (astro.config.mjs) doesn't touch.
import * as pako from "pako/lib/inflate.js";
import UTIF from "utif2";
import { describe, expect, it } from "vitest";
import { orient } from "../orient";
import type { Pixels } from "../pixels";
import { inflateRaw } from "./pako-shim";
import { decodeTiff } from "./tiff";

// The TIFF decoder hook on the committed fixtures
// (tests/fixtures/images/converters/generate.py): every page 160 × 120 upright, a solid color, a
// dark bar along the top and a white disc; the alpha files are transparent in the left quarter.
const path = (name: string) => `tests/fixtures/images/converters/${name}`;
const file = (name: string) => new File([readFileSync(path(name))], name, { lastModified: 1 });

const at = ({ data, width }: Pixels, x: number, y: number) => {
  const i = (y * width + x) * 4;
  return [...data.subarray(i, i + 4)];
};
const near = (actual: number[], expected: number[], tolerance = 0) =>
  actual.every((value, i) => Math.abs(value - (expected[i] ?? 0)) <= tolerance);

async function page(name: string, index = 0) {
  const outcome = await decodeTiff(file(name), index);
  if (!outcome.ok) throw new Error(`${name}: ${outcome.code} ${outcome.detail}`);
  return outcome.value;
}

const TEAL = [16, 112, 128, 255];
const DARK = [20, 20, 20, 255];
const WHITE = [255, 255, 255, 255];

describe("decodeTiff", () => {
  it.each([
    ["tiff-packbits.tiff", 0],
    ["tiff-cmyk.tiff", 0],
    ["tiff-deflate.tiff", 0],
    ["tiff-jpeg.tiff", 12],
  ])("%s: the pattern, exact or within the JPEG error", async (name, tolerance) => {
    const { pixels, pages } = await page(name);
    expect(pages).toBe(1);
    expect([pixels.width, pixels.height]).toEqual([160, 120]);
    expect(near(at(pixels, 140, 100), TEAL, tolerance)).toBe(true);
    expect(near(at(pixels, 140, 3), DARK, tolerance)).toBe(true);
    expect(near(at(pixels, 73, 60), WHITE, tolerance)).toBe(true);
  });

  it("keeps the transparent quarter of the Deflate RGBA file", async () => {
    const { pixels } = await page("tiff-deflate.tiff");
    expect(at(pixels, 10, 60)[3]).toBe(0);
    expect(at(pixels, 140, 100)[3]).toBe(255);
  });

  it("reads every page of the LZW file in order", async () => {
    const colors = [
      [200, 40, 40, 255],
      [40, 160, 70, 255],
      [40, 70, 200, 255],
    ];
    for (const [index, color] of colors.entries()) {
      const { pixels, pages } = await page("tiff-lzw-3-pages.tiff", index);
      expect(pages).toBe(3);
      expect(at(pixels, 140, 100)).toEqual(color);
    }
    expect(await decodeTiff(file("tiff-lzw-3-pages.tiff"), 3)).toMatchObject({ code: "damaged" });
  });

  it("turns the Orientation 6 file upright", async () => {
    const { pixels } = await page("tiff-exif-orientation-6.tiff");
    expect([pixels.width, pixels.height]).toEqual([160, 120]);
    expect(at(pixels, 80, 3)).toEqual(DARK);
    expect(at(pixels, 80, 117)).toEqual(TEAL);
  });

  it("reads 16-bit grey and both fax compressions", async () => {
    const grey = (await page("tiff-grey-16bit.tiff")).pixels;
    const [r = 0, g = 0, b = 0] = at(grey, 140, 100);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(Math.abs(r - 85)).toBeLessThanOrEqual(2);
    for (const name of ["tiff-g4-1bit.tiff", "tiff-g3-1bit.tiff"]) {
      const { pixels } = await page(name);
      expect(at(pixels, 80, 3), name).toEqual([0, 0, 0, 255]);
      expect(at(pixels, 140, 100), name).toEqual(WHITE);
    }
  });

  it("refuses a page over the pixel limit before decompressing it", async () => {
    // The 3-page file with page 0 patched to 60,000 × 60,000 (LZW strips untouched).
    const bytes = new Uint8Array(readFileSync(path("tiff-lzw-3-pages.tiff")));
    const ifds = UTIF.decode(bytes.slice().buffer);
    expect(ifds[0]?.t256?.[0]).toBe(160);
    const view = new DataView(bytes.buffer);
    const ifd0 = view.getUint32(4, true);
    for (let n = 0; n < view.getUint16(ifd0, true); n++) {
      const entry = ifd0 + 2 + n * 12;
      const tag = view.getUint16(entry, true);
      if (tag !== 256 && tag !== 257) continue;
      if (view.getUint16(entry + 2, true) === 3) view.setUint16(entry + 8, 60_000, true);
      else view.setUint32(entry + 8, 60_000, true);
    }
    const big = new File([bytes], "big.tiff");
    expect(await decodeTiff(big, 0)).toMatchObject({ ok: false, code: "too-many-pixels" });
  });

  it("refuses compressions outside the tested set and unreadable files", async () => {
    const bytes = new Uint8Array(readFileSync(path("tiff-packbits.tiff")));
    const view = new DataView(bytes.buffer);
    const ifd0 = view.getUint32(4, true);
    for (let n = 0; n < view.getUint16(ifd0, true); n++) {
      const entry = ifd0 + 2 + n * 12;
      if (view.getUint16(entry, true) === 259) view.setUint16(entry + 8, 6, true); // old JPEG
    }
    expect(await decodeTiff(new File([bytes], "old.tiff"), 0)).toMatchObject({
      code: "unsupported-variant",
      detail: "TIFF compression 6",
    });
    const truncated = new File([bytes.subarray(0, 8)], "cut.tiff");
    expect((await decodeTiff(truncated, 0)).ok).toBe(false);
  });
});

describe("pako shim", () => {
  it("inflates the Deflate fixture's strips exactly as pako does", () => {
    const bytes = new Uint8Array(readFileSync(path("tiff-deflate.tiff")));
    const [ifd] = UTIF.decode(bytes.slice().buffer);
    const offsets = (ifd?.t273 ?? []) as number[];
    const counts = (ifd?.t279 ?? []) as number[];
    expect(offsets.length).toBeGreaterThan(0);
    offsets.forEach((offset, i) => {
      // As UTIF does: skip the 2-byte zlib header and the 4-byte Adler-32 trailer.
      const raw = bytes.subarray(offset + 2, offset + (counts[i] ?? 0) - 4);
      expect(Buffer.from(inflateRaw(raw)).equals(Buffer.from(pako.inflateRaw(raw)))).toBe(true);
    });
  });
});

describe("orient", () => {
  // A 3 × 2 image whose pixels are numbered 0…5 in their red channel.
  const stored: Pixels = {
    width: 3,
    height: 2,
    data: Uint8ClampedArray.from([0, 1, 2, 3, 4, 5].flatMap((v) => [v, 0, 0, 255])),
  };
  const reds = (pixels: Pixels) => [...pixels.data].filter((_, i) => i % 4 === 0);

  it.each([
    [1, 3, [0, 1, 2, 3, 4, 5]],
    [2, 3, [2, 1, 0, 5, 4, 3]],
    [3, 3, [5, 4, 3, 2, 1, 0]],
    [4, 3, [3, 4, 5, 0, 1, 2]],
    [5, 2, [0, 3, 1, 4, 2, 5]],
    [6, 2, [3, 0, 4, 1, 5, 2]],
    [7, 2, [5, 2, 4, 1, 3, 0]],
    [8, 2, [2, 5, 1, 4, 0, 3]],
  ])("orientation %i", (orientation, width, expected) => {
    const upright = orient(stored, orientation);
    expect(upright.width).toBe(width);
    expect(reds(upright)).toEqual(expected);
  });
});
