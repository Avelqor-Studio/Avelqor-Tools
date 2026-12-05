/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEADER_BYTES, headerSize, tiffSize } from "./dimensions";
import { FORMATS, type FormatId, isSvgText, sniffImage } from "./formats";
import { isAnimated } from "./frames";

// The converter formats against the committed fixtures
// (tests/fixtures/images/converters/generate.py): signature, header size, animation.
const fixture = (name: string) =>
  new Uint8Array(readFileSync(`tests/fixtures/images/converters/${name}`)).subarray(
    0,
    HEADER_BYTES,
  );
const text = (value: string) => new TextEncoder().encode(value);

const CASES: readonly [string, FormatId, number, number, boolean][] = [
  ["png-alpha-text.png", "png", 160, 120, false],
  ["jpeg-exif-gps.jpg", "jpeg", 160, 120, false],
  ["webp-alpha-exif.webp", "webp", 160, 120, false],
  ["webp-animated.webp", "webp", 160, 120, true],
  ["gif-still.gif", "gif", 160, 120, false],
  ["gif-animated.gif", "gif", 160, 120, true],
  ["bmp-24.bmp", "bmp", 160, 120, false],
  ["avif-alpha-exif.avif", "avif", 160, 120, false],
  ["avif-animated.avif", "avif", 160, 120, true],
  ["tiff-lzw-3-pages.tiff", "tiff", 160, 120, false],
  ["tiff-jpeg.tiff", "tiff", 160, 120, false],
  ["tiff-grey-16bit.tiff", "tiff", 160, 120, false],
  ["tiff-cmyk.tiff", "tiff", 160, 120, false],
  ["tiff-g4-1bit.tiff", "tiff", 160, 120, false],
  // Stored sideways (Orientation 6): the header gives the stored size.
  ["tiff-exif-orientation-6.tiff", "tiff", 120, 160, false],
];

describe("converter formats", () => {
  it.each(CASES)("%s: %s, %i × %i, animated %s", (name, format, width, height, animated) => {
    const head = fixture(name);
    expect(sniffImage(head)).toBe(format);
    expect(headerSize(format, head)).toEqual({ width, height });
    expect(isAnimated(format, head)).toBe(animated);
  });

  it("never takes AVIF for HEIC, nor HEIC for AVIF", () => {
    const ftyp = (major: string, ...compatible: string[]) =>
      text(
        `\0\0\0${String.fromCharCode(16 + 4 * compatible.length)}ftyp${major}\0\0\0\0${compatible.join("")}`,
      );
    expect(sniffImage(ftyp("avif", "mif1", "miaf"))).toBe("avif");
    expect(sniffImage(ftyp("mif1", "avif"))).toBe("avif");
    expect(sniffImage(ftyp("heic", "mif1", "heic"))).toBe("heic");
    expect(sniffImage(ftyp("mif1", "heic"))).toBe("heic");
    expect(sniffImage(ftyp("isom", "mp41"))).toBeNull();
  });

  it("reads BMP's core header and top-down rows, and refuses a bare BM", () => {
    const core = new Uint8Array(26);
    core.set(text("BM"));
    core.set([12, 0, 0, 0, 0x40, 0x01, 0xf0, 0x00], 14);
    expect(sniffImage(core)).toBe("bmp");
    expect(headerSize("bmp", core)).toEqual({ width: 320, height: 240 });
    const topDown = new Uint8Array(54);
    topDown.set(text("BM"));
    topDown.set([40, 0, 0, 0, 10, 0, 0, 0, 0xf6, 0xff, 0xff, 0xff], 14);
    expect(headerSize("bmp", topDown)).toEqual({ width: 10, height: 10 });
    expect(sniffImage(text("BM and some text"))).toBeNull();
  });

  it("reads a big-endian TIFF directory and returns null when it lies past the bytes", () => {
    const be = new Uint8Array(8 + 2 + 24);
    be.set([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 2]);
    be.set([1, 0, 0, 4, 0, 0, 0, 1, 0, 0, 0x1f, 0x40], 10); // ImageWidth LONG 8000
    be.set([1, 1, 0, 3, 0, 0, 0, 1, 0x17, 0x70, 0, 0], 22); // ImageLength SHORT 6000
    expect(sniffImage(be)).toBe("tiff");
    expect(tiffSize(be)).toEqual({ width: 8000, height: 6000 });
    const far = be.slice();
    far.set([0, 0, 0x10, 0], 4);
    expect(tiffSize(far)).toBeNull();
    expect(sniffImage(text("II+\0"))).toBeNull(); // BigTIFF
  });

  it("finds SVG by its text after a BOM, declaration, comments and doctype", () => {
    expect(isSvgText(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(true);
    expect(
      isSvgText(
        text(
          '\uFEFF<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg [ <!ENTITY a "b"> ]>\n<svg>',
        ),
      ),
    ).toBe(true);
    expect(isSvgText(text("<svgfoo>"))).toBe(false);
    expect(isSvgText(text("<html><svg></svg></html>"))).toBe(false);
    expect(isSvgText(text("<!-- never closed <svg>"))).toBe(false);
    expect(isSvgText(Uint8Array.from([0x1f, 0x8b, 8, 0]))).toBe(false); // .svgz
    expect(sniffImage(text("<svg viewBox='0 0 1 1'/>"))).toBe("svg");
  });

  it("knows ICO by its directory header, as output only", () => {
    expect(sniffImage(Uint8Array.from([0, 0, 1, 0, 1, 0]))).toBe("ico");
    expect(sniffImage(Uint8Array.from([0, 0, 1, 0, 0, 0]))).toBeNull();
    expect(FORMATS.ico).toMatchObject({ decode: "none", encode: "hook", extension: "ico" });
    expect(FORMATS.tiff).toMatchObject({ decode: "hook", encode: "none" });
    expect(FORMATS.svg).toMatchObject({ decode: "page", encode: "none" });
  });
});
