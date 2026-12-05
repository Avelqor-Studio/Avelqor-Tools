/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { orientationTiff as minimalTiff, orientationSegment } from "./orientation-exif";
import { readMetadata } from "./read";
import { stripMetadata } from "./strip";
import {
  ascii,
  buildTiff,
  concat,
  exifSegment,
  gpsEntries,
  JFIF,
  jpeg,
  jumbfBox,
  jumbfSegments,
  mpfJpeg,
  photoshopSegment,
  png,
  pngChunk,
  riffChunk,
  SHORT,
  segment,
  VP8L,
  webp,
  xmpPacket,
  xmpSegment,
} from "./test-builders";
import { findResidue, verifyClean } from "./verify";

const load = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));
const residue = (bytes: Uint8Array) => findResidue(readMetadata(bytes));

describe("verifyClean on stripped fixtures", () => {
  it.each(["jpeg-c2pa.jpg", "png-c2pa.png", "png-exif-xmp-icc.png", "webp-exif-xmp-icc.webp"])(
    "accepts the cleaned %s and refuses the input",
    (name) => {
      const input = load(name);
      const result = stripMetadata(input);
      if (!result.ok) throw new Error(result.detail);
      expect(verifyClean(readMetadata(result.bytes))).toEqual({ ok: true });
      expect(verifyClean(readMetadata(input)).ok).toBe(false);
    },
  );

  it("accepts the minimal Orientation EXIF in every container", () => {
    const app1 = orientationSegment(6);
    const tiff = minimalTiff(6);
    if (!app1 || !tiff) throw new Error("no minimal EXIF");
    expect(residue(jpeg([JFIF, app1]))).toEqual([]);
    expect(residue(png([pngChunk("eXIf", tiff)]))).toEqual([]);
    expect(residue(webp([riffChunk("VP8L", VP8L), riffChunk("EXIF", tiff)]))).toEqual([]);
  });
});

describe("verifyClean: each residue alone", () => {
  const tiff = (spec: Omit<Parameters<typeof buildTiff>[0], "byteOrder">) =>
    exifSegment(buildTiff({ byteOrder: "II", ...spec }));

  it.each([
    ["exif", jpeg([tiff({ ifd0: [{ tag: 0x0131, type: 2, value: "app" }] })])],
    ["exif", jpeg([tiff({ ifd0: [{ tag: 0x0112, type: SHORT, value: [1] }], exif: [] })])],
    ["thumbnail", jpeg([segment(0xe0, concat(ascii("JFXX\0"), [0x10], [0xff, 0xd8, 0xff, 0xd9]))])],
    ["xmp", jpeg([xmpSegment(xmpPacket(""))])],
    ["iptc", jpeg([photoshopSegment("Someone")])],
    ["c2pa", jpeg(jumbfSegments(1, jumbfBox(true, ascii("{}")), 1000))],
    ["comment", jpeg([segment(0xfe, ascii("hello"))])],
    ["comment", png([pngChunk("tEXt", concat(ascii("Comment\0"), ascii("hi")))])],
    ["png-time", png([], [pngChunk("tIME", [0x07, 0xea, 1, 2, 3, 4, 5])])],
    ["trailer", concat(png([]), [1, 2, 3])],
    ["trailer", concat(webp([riffChunk("VP8L", VP8L)]), [1, 2])],
    ["trailer", jpeg([JFIF], new Uint8Array([1, 2, 3]))],
    ["incomplete", jpeg([JFIF]).subarray(0, 30)],
  ] as const)("finds %s", (kind, bytes) => {
    expect(residue(bytes)).toContain(kind);
    expect(verifyClean(readMetadata(bytes)).ok).toBe(false);
  });

  it("finds an IFD1 without a thumbnail as EXIF data", () => {
    const ifd1 = jpeg([
      tiff({
        ifd0: [{ tag: 0x0112, type: SHORT, value: [6] }],
        ifd1: [{ tag: 0x0128, type: SHORT, value: [2] }],
      }),
    ]);
    expect(residue(ifd1)).toEqual(["exif"]);
  });

  it("finds GPS, an IFD1 thumbnail and MPF", () => {
    const gps = jpeg([tiff({ ifd0: [], gps: gpsEntries(48.8, 2.29) })]);
    expect(residue(gps)).toEqual(expect.arrayContaining(["exif", "gps"]));
    const thumb = jpeg([tiff({ ifd0: [], thumbnail: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) })]);
    expect(residue(thumb)).toContain("thumbnail");
    const mpf = mpfJpeg([JFIF], jpeg([JFIF]));
    expect(residue(mpf)).toEqual(expect.arrayContaining(["mpf", "trailer"]));
  });

  it("finds a malformed tIME through the incomplete parse", () => {
    expect(residue(png([pngChunk("tIME", [1])]))).toContain("incomplete");
  });

  it("refuses a file that is not an image", () => {
    expect(residue(ascii("not an image"))).toContain("incomplete");
  });
});
