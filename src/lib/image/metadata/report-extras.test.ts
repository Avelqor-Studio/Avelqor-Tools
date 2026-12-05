/// <reference types="node" />
// Report fields added for the EXIF remover: JFIF/JFXX thumbnails, IFD0 tag list,
// density tags and the malformed tIME warning.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readMetadata } from "./read";
import {
  ascii,
  buildTiff,
  concat,
  exifSegment,
  JFIF,
  jpeg,
  LONG,
  png,
  pngChunk,
  riffChunk,
  SHORT,
  segment,
  VP8L,
  webp,
} from "./test-builders";

const RATIONAL = 5;
const load = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));

/** JFIF APP0 with a `width`×`height` RGB thumbnail. */
const jfifWithThumbnail = (width: number, height: number) =>
  segment(
    0xe0,
    concat(
      ascii("JFIF\0"),
      [1, 2, 0, 0, 1, 0, 1, width, height],
      new Uint8Array(width * height * 3),
    ),
  );

describe("readMetadata: JFIF and JFXX thumbnails", () => {
  it("reports none for a plain JFIF APP0", () => {
    expect(readMetadata(jpeg([JFIF])).jfifThumbnail).toBe(false);
  });

  it("reports a JFIF APP0 that declares a thumbnail size", () => {
    expect(readMetadata(jpeg([jfifWithThumbnail(2, 1)])).jfifThumbnail).toBe(true);
  });

  it("reports every JFXX extension", () => {
    for (const code of [0x10, 0x11, 0x13]) {
      const jfxx = segment(0xe0, concat(ascii("JFXX\0"), [code], [0xff, 0xd8, 0xff, 0xd9]));
      expect(readMetadata(jpeg([JFIF, jfxx])).jfifThumbnail).toBe(true);
    }
  });

  it("does not read thumbnail bytes past a short JFIF segment", () => {
    // 5-byte payload "JFIF\0": bytes 12 and 13 would belong to the next segment.
    const short = segment(0xe0, ascii("JFIF\0"));
    const next = segment(0xe2, concat(ascii("XXXXXXXX"), [1, 1, 1, 1]));
    expect(readMetadata(jpeg([short, next])).jfifThumbnail).toBe(false);
  });

  it("is false for PNG and WebP", () => {
    expect(readMetadata(png([])).jfifThumbnail).toBe(false);
    expect(readMetadata(webp([riffChunk("VP8L", VP8L)])).jfifThumbnail).toBe(false);
  });
});

describe("readMetadata: IFD0 tags and density", () => {
  it("lists IFD0 tags in file order, unknown types included", () => {
    const tiff = buildTiff({
      byteOrder: "II",
      ifd0: [
        { tag: 0x0112, type: SHORT, value: [6] },
        { tag: 0x0131, type: 2, value: "x" },
        { tag: 0x9999, type: 99, value: [1, 2, 3, 4] },
      ],
    });
    expect(readMetadata(jpeg([exifSegment(tiff)])).exifIfd0Tags).toEqual([0x0112, 0x0131, 0x9999]);
  });

  it("is empty without EXIF", () => {
    const report = readMetadata(jpeg([JFIF]));
    expect(report.exifIfd0Tags).toEqual([]);
    expect(report.exifIfd1Tags).toEqual([]);
    expect(report.exifDensity).toBeNull();
  });

  it("lists IFD1 tags, with or without a thumbnail", () => {
    const tiff = buildTiff({
      byteOrder: "MM",
      ifd0: [{ tag: 0x0112, type: SHORT, value: [1] }],
      ifd1: [{ tag: 0x0128, type: SHORT, value: [2] }],
    });
    const report = readMetadata(jpeg([exifSegment(tiff)]));
    expect(report.exifIfd0Tags).toEqual([0x0112]);
    expect(report.exifIfd1Tags).toEqual([0x0128]);
    expect(report.exif?.thumbnail).toBeNull();
  });

  it("reads resolution and pixel dimensions", () => {
    const tiff = buildTiff({
      byteOrder: "MM",
      ifd0: [
        { tag: 0x011a, type: RATIONAL, value: [144, 1] },
        { tag: 0x011b, type: RATIONAL, value: [288, 2] },
        { tag: 0x0128, type: SHORT, value: [2] },
      ],
      exif: [
        { tag: 0xa002, type: LONG, value: [12] },
        { tag: 0xa003, type: SHORT, value: [8] },
      ],
    });
    expect(readMetadata(jpeg([exifSegment(tiff)])).exifDensity).toEqual({
      unit: 2,
      x: 144,
      y: 144,
      pixelWidth: 12,
      pixelHeight: 8,
    });
  });

  it("reads density without adding warnings when a value is out of bounds", () => {
    const tiff = buildTiff({
      byteOrder: "II",
      ifd0: [{ tag: 0x011a, type: RATIONAL, value: [72, 1] }],
    });
    // Point XResolution's value past the block: entry 0 value offset at 8 + 2 + 8.
    const broken = tiff.slice();
    new DataView(broken.buffer).setUint32(18, 0xffff, true);
    const report = readMetadata(jpeg([exifSegment(broken)]));
    expect(report.exifDensity).toBeNull();
    expect(report.complete).toBe(true);
  });

  it("reads the fixtures' EXIF tag lists", () => {
    const report = readMetadata(load("png-exif-xmp-icc.png"));
    expect(report.exifIfd0Tags).toContain(0x010f);
    expect(report.exifIfd0Tags).toContain(0x8825);
  });
});

describe("readMetadata: tIME", () => {
  it("warns about a tIME chunk that is not 7 bytes", () => {
    const report = readMetadata(png([], [pngChunk("tIME", [1, 2, 3])]));
    expect(report.pngTime).toBeNull();
    expect(report.complete).toBe(false);
    expect(report.warnings.map((warning) => warning.code)).toContain("malformed");
  });

  it("does not warn about a valid one", () => {
    const report = readMetadata(png([], [pngChunk("tIME", [0x07, 0xea, 1, 2, 3, 4, 5])]));
    expect(report.complete).toBe(true);
  });
});
