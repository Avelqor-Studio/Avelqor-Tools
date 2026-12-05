/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scanJpeg } from "./jpeg";
import { scanPng } from "./png";
import { readMetadata } from "./read";
import { scanWebp } from "./webp";

// The committed fixtures; expected values come from tests/fixtures/images/README.md and
// were cross-checked with ExifTool 13.60.
const load = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));

const SHARED_EXIF = {
  make: "Avelqor",
  model: "Synthetic Fixture",
  software: "avelqor-fixture-generator 1",
  artist: "Avelqor Studio",
  copyright: "Avelqor Studio test fixture, free to use",
  imageDescription: "Avelqor synthetic test fixture",
  dateTimeOriginal: "2026:11:01 12:00:00",
  dateTimeDigitized: "2026:11:01 12:00:00",
  dateTime: "2026:11:01 12:00:00",
  offsetTimeOriginal: "+00:00",
  orientation: null,
  xpAuthor: null,
  ownerName: null,
  bodySerialNumber: null,
  lensSerialNumber: null,
  makerNote: false,
  userComment: false,
};

describe("png-exif-xmp-icc.png", () => {
  const bytes = load("png-exif-xmp-icc.png");
  const report = readMetadata(bytes);

  it("walks every chunk, including those after IDAT", () => {
    const layout = scanPng(bytes);
    expect(layout.complete).toBe(true);
    expect(layout.units.map((unit) => `${unit.type}×${unit.count}`)).toEqual([
      "signature×1",
      "IHDR×1",
      "iCCP×1",
      "gAMA×1",
      "cHRM×1",
      "pHYs×1",
      "eXIf×1",
      "iTXt×1",
      "tEXt×1",
      "IDAT×2",
      "zTXt×1",
      "tIME×1",
      "IEND×1",
    ]);
    expect(layout.units.at(-1)?.end).toBe(133_450);
  });

  it("reads EXIF (II), GPS at the Eiffel Tower and the IFD1 thumbnail", () => {
    expect(report.complete).toBe(true);
    expect(report.warnings).toEqual([]);
    expect(report.exif).toMatchObject({ byteOrder: "II", ...SHARED_EXIF });
    expect(report.exif?.gps?.tags).toBe(7);
    expect(report.exif?.gps?.position?.latitude).toBeCloseTo(48.858222, 6);
    expect(report.exif?.gps?.position?.longitude).toBeCloseTo(2.2945, 6);
    expect(report.exif?.gps?.altitude).toBe(35);
    // ExifTool: ThumbnailLength 2598, ThumbnailOffset 740 (relative to the TIFF header at 506).
    expect(report.exif?.thumbnail).toEqual({ offset: 506 + 740, length: 2598 });
  });

  it("reads the XMP GPS, the text chunks before and after IDAT, tIME and ICC", () => {
    expect(report.xmp).toMatchObject({ packets: 1, compressed: false, c2paRemote: false });
    expect(report.xmp?.position?.latitude).toBeCloseTo(48.858222, 5);
    expect(report.xmp?.position?.longitude).toBeCloseTo(2.2945, 5);
    expect(report.comments.map((comment) => comment.keyword)).toEqual(["Comment", "Description"]);
    expect(report.pngTime).toBe("2026-11-01 12:00:00");
    expect(report).toMatchObject({ icc: true, srgb: false, iptc: false, c2pa: null, mpf: false });
  });
});

describe("webp-exif-xmp-icc.webp", () => {
  const bytes = load("webp-exif-xmp-icc.webp");
  const report = readMetadata(bytes);

  it("walks the RIFF chunks including the XMP pad byte", () => {
    const layout = scanWebp(bytes);
    expect(layout.complete).toBe(true);
    expect(layout.riffSize).toBe(6436);
    expect(layout.vp8xFlags).toBe(0x2c);
    expect(layout.vp8xFlagsOffset).toBe(20);
    expect(layout.units.map((unit) => [unit.fourcc, unit.dataLength])).toEqual([
      ["RIFF", 4],
      ["VP8X", 10],
      ["ICCP", 588],
      ["VP8 ", 1622],
      ["EXIF", 3338],
      ["XMP ", 833],
    ]);
    expect(layout.units.at(-1)?.end).toBe(6444); // 833 + pad byte
  });

  it("reads EXIF (MM without Exif prefix) and GPS at Christ the Redeemer", () => {
    expect(report.complete).toBe(true);
    expect(report.warnings).toEqual([]);
    expect(report.exif).toMatchObject({ byteOrder: "MM", ...SHARED_EXIF });
    expect(report.exif?.gps?.position?.latitude).toBeCloseTo(-22.951944, 6);
    expect(report.exif?.gps?.position?.longitude).toBeCloseTo(-43.210556, 6);
    expect(report.exif?.gps?.altitude).toBe(700);
    expect(report.exif?.thumbnail).toEqual({ offset: 3004, length: 2598 }); // ExifTool
    expect(report.xmp?.position?.latitude).toBeCloseTo(-22.951944, 5);
    expect(report.xmp?.position?.longitude).toBeCloseTo(-43.210556, 5);
    expect(report).toMatchObject({ icc: true, comments: [], c2pa: null });
  });
});

describe("jpeg-c2pa.jpg", () => {
  const bytes = load("jpeg-c2pa.jpg");
  const report = readMetadata(bytes);

  it("walks the segments in file order", () => {
    const layout = scanJpeg(bytes);
    expect(layout.complete).toBe(true);
    expect(layout.units.map((unit) => unit.kind)).toEqual([
      "soi",
      "jfif",
      "c2pa",
      "c2pa",
      "c2pa",
      "c2pa",
      "exif",
      "icc",
      "table",
      "table",
      "frame",
      "table",
      "table",
      "table",
      "table",
      "scan",
      "entropy",
      "eoi",
    ]);
    const app11 = layout.units.filter((unit) => unit.marker === 0xeb);
    expect(app11.map((unit) => unit.dataLength + 2)).toEqual([64_010, 64_018, 64_018, 40_153]);
    expect(app11.reduce((sum, unit) => sum + unit.end - unit.offset, 0)).toBe(232_207);
    expect(layout.units.find((unit) => unit.marker === 0xc0)?.marker).toBe(0xc0); // SOF0
    expect(layout.trailerOffset).toBeNull();
    expect(layout.eoiOffset).toBe(448_845);
  });

  it("reads the C2PA store over four APP11 segments", () => {
    expect(report.c2pa).toEqual({ units: 4, bytes: 232_135, complete: true });
    expect(report.xmp).toBeNull();
  });

  it("reads EXIF (MM) and GPS at the Sydney Opera House", () => {
    expect(report.complete).toBe(true);
    expect(report.warnings).toEqual([]);
    expect(report.exif).toMatchObject({ byteOrder: "MM", ...SHARED_EXIF });
    expect(report.exif?.gps?.position?.latitude).toBeCloseTo(-33.856783, 6);
    expect(report.exif?.gps?.position?.longitude).toBeCloseTo(151.215297, 6);
    expect(report.exif?.gps?.altitude).toBe(5);
    expect(report.exif?.thumbnail).toEqual({ offset: 232_977, length: 1945 }); // ExifTool
    expect(report).toMatchObject({ icc: true, mpf: false, trailer: null, comments: [] });
  });
});

describe("png-c2pa.png", () => {
  const bytes = load("png-c2pa.png");

  it("finds only the caBX C2PA store", () => {
    expect(scanPng(bytes).units.map((unit) => [unit.type, unit.dataLength])).toEqual([
      ["signature", 8],
      ["IHDR", 13],
      ["caBX", 54_212],
      ["IDAT", 40_822],
      ["IEND", 0],
    ]);
    const report = readMetadata(bytes);
    expect(report).toMatchObject({
      complete: true,
      exif: null,
      xmp: null,
      icc: false,
      comments: [],
      c2pa: { units: 1, bytes: 54_212, complete: true },
    });
  });
});
