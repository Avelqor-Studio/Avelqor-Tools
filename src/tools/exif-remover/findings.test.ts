/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readMetadata } from "../../lib/image/metadata/read";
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
  xmpPacket,
  xmpSegment,
} from "../../lib/image/metadata/test-builders";
import { type Findings, hasFindings, summarize } from "./findings";

const RATIONAL = 5;
const load = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));

function findings(bytes: Uint8Array): Findings {
  const result = summarize(readMetadata(bytes));
  if (!result) throw new Error("not an image");
  return result;
}

const SHARED = {
  device: { make: "Avelqor", model: "Synthetic Fixture", serial: false },
  taken: "2026:11:01 12:00:00 +00:00",
  software: "avelqor-fixture-generator 1",
  authors: ["Avelqor Studio", "Avelqor Studio test fixture, free to use"],
  thumbnail: true,
  otherExif: true,
  icc: true,
  complete: true,
};

describe("summarize: fixtures (values from tests/fixtures/images/README.md)", () => {
  it("jpeg-c2pa.jpg: Sydney Opera House, C2PA, one description", () => {
    const result = findings(load("jpeg-c2pa.jpg"));
    expect(result).toMatchObject({ ...SHARED, format: "jpeg", c2pa: true, xmp: false });
    expect(result.gps?.position?.latitude).toBeCloseTo(-33.856783, 5);
    expect(result.gps?.position?.longitude).toBeCloseTo(151.215297, 5);
    expect(result.gps?.altitude).toBe(5);
    expect(result.comments).toBe(1);
  });

  it("png-exif-xmp-icc.png: Eiffel Tower, XMP, PNG text and tIME", () => {
    const result = findings(load("png-exif-xmp-icc.png"));
    expect(result).toMatchObject({ ...SHARED, format: "png", xmp: true, c2pa: false });
    expect(result.gps?.position?.latitude).toBeCloseTo(48.858222, 5);
    expect(result.gps?.position?.longitude).toBeCloseTo(2.2945, 5);
    expect(result.otherDates).toEqual(["2026-11-01 12:00:00 UTC"]);
    // tEXt Comment, zTXt Description, EXIF ImageDescription.
    expect(result.comments).toBe(3);
  });

  it("webp-exif-xmp-icc.webp: Christ the Redeemer, XMP", () => {
    const result = findings(load("webp-exif-xmp-icc.webp"));
    expect(result).toMatchObject({ ...SHARED, format: "webp", xmp: true });
    expect(result.gps?.position?.latitude).toBeCloseTo(-22.951944, 5);
    expect(result.gps?.position?.longitude).toBeCloseTo(-43.210556, 5);
    expect(result.gps?.altitude).toBe(700);
  });

  it("png-c2pa.png: C2PA only", () => {
    const result = findings(load("png-c2pa.png"));
    expect(result).toMatchObject({ gps: null, device: null, c2pa: true, otherExif: false });
    expect(hasFindings(result)).toBe(true);
  });
});

describe("summarize: single fields", () => {
  const exif = (spec: Omit<Parameters<typeof buildTiff>[0], "byteOrder">) =>
    exifSegment(buildTiff({ byteOrder: "MM", ...spec }));

  it("takes GPS from XMP when EXIF has none", () => {
    const xml = xmpPacket(
      '<rdf:Description exif:GPSLatitude="48,51.4933N" exif:GPSLongitude="2,17.67E"/>',
    );
    const result = findings(jpeg([JFIF, xmpSegment(xml)]));
    expect(result.gps?.position?.latitude).toBeCloseTo(48.858222, 5);
    expect(result.gps?.altitude).toBeNull();
    expect(result.xmp).toBe(true);
  });

  it("reports a GPS IFD without a readable position", () => {
    const result = findings(
      jpeg([exif({ ifd0: [], gps: [{ tag: 0, type: 1, value: [2, 3, 0, 0] }] })]),
    );
    expect(result.gps).toEqual({ position: null, altitude: null });
  });

  it("reports serial numbers and XPAuthor/owner names", () => {
    const result = findings(
      jpeg([
        exif({
          ifd0: [{ tag: 0x9c9d, type: 1, value: new Uint8Array([0x41, 0, 0x42, 0, 0, 0]) }],
          exif: [
            { tag: 0xa430, type: 2, value: "Owner" },
            { tag: 0xa431, type: 2, value: "SN123" },
          ],
        }),
      ]),
    );
    expect(result.device).toEqual({ make: null, model: null, serial: true });
    expect(result.authors).toEqual(["AB", "Owner"]);
  });

  it("reports a JFXX thumbnail", () => {
    const jfxx = segment(0xe0, concat(ascii("JFXX\0"), [0x10], [0xff, 0xd8, 0xff, 0xd9]));
    expect(findings(jpeg([JFIF, jfxx])).thumbnail).toBe(true);
  });

  it("finds nothing in a bare image, and keeps only Orientation in view", () => {
    const bare = findings(jpeg([JFIF]));
    expect(hasFindings(bare)).toBe(false);
    const oriented = findings(jpeg([exif({ ifd0: [{ tag: 0x0112, type: SHORT, value: [6] }] })]));
    expect(oriented.orientation).toBe(6);
    expect(hasFindings(oriented)).toBe(false);
    expect(findings(png([])).orientation).toBeNull();
  });

  it("counts other IFD0 tags as other EXIF data", () => {
    const result = findings(jpeg([exif({ ifd0: [{ tag: 0x0128, type: SHORT, value: [2] }] })]));
    expect(result.otherExif).toBe(true);
  });

  it("is null for a file that is not an image", () => {
    expect(summarize(readMetadata(ascii("hello")))).toBeNull();
  });
});

describe("summarize: sizeMayChange (intrinsic size)", () => {
  const density = (x: number, unit: number, width = 12, height = 8) =>
    buildTiff({
      byteOrder: "II",
      ifd0: [
        { tag: 0x011a, type: RATIONAL, value: [x, 1] },
        { tag: 0x011b, type: RATIONAL, value: [x, 1] },
        { tag: 0x0128, type: SHORT, value: [unit] },
      ],
      exif: [
        { tag: 0xa002, type: LONG, value: [width] },
        { tag: 0xa003, type: LONG, value: [height] },
      ],
    });

  it("flags JPEG and PNG with 144 dpi and pixel dimensions (measured in Chromium/Firefox)", () => {
    expect(findings(jpeg([exifSegment(density(144, 2))])).sizeMayChange).toBe(true);
    expect(findings(png([pngChunk("eXIf", density(144, 2))])).sizeMayChange).toBe(true);
  });

  it("does not flag 72 dpi, and converts centimetres", () => {
    expect(findings(jpeg([exifSegment(density(72, 2))])).sizeMayChange).toBe(false);
    // 28 px/cm is 71.12 dpi.
    expect(findings(jpeg([exifSegment(density(28, 3))])).sizeMayChange).toBe(true);
  });

  it("does not flag WebP (no engine sizes WebP from EXIF) or missing dimensions", () => {
    const tiff = density(144, 2);
    expect(findings(webp([riffChunk("VP8L", VP8L), riffChunk("EXIF", tiff)])).sizeMayChange).toBe(
      false,
    );
    expect(findings(jpeg([exifSegment(density(144, 2, 0, 0))])).sizeMayChange).toBe(false);
  });
});
