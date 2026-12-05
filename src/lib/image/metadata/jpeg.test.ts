import { describe, expect, it } from "vitest";
import { MAX_JPEG_UNITS } from "./common";
import { type JpegLayout, scanJpeg } from "./jpeg";
import {
  ascii,
  concat,
  exifSegment,
  extendedXmpSegments,
  JFIF,
  JPEG_BODY,
  jpeg,
  jumbfBox,
  jumbfSegments,
  mpfJpeg,
  orientationTiff,
  photoshopSegment,
  segment,
  xmpPacket,
  xmpSegment,
} from "./test-builders";

const kinds = (layout: JpegLayout) => layout.units.map((unit) => unit.kind);

/** Units tile the input with no gap or overlap. */
function expectTiling(layout: JpegLayout, length: number): void {
  expect(layout.units[0]?.offset).toBe(0);
  for (let i = 1; i < layout.units.length; i++) {
    expect(layout.units[i]?.offset).toBe(layout.units[i - 1]?.end);
  }
  expect(layout.units.at(-1)?.end).toBe(length);
}

describe("scanJpeg", () => {
  it("classifies APP segments and tiles the file", () => {
    const file = jpeg([
      JFIF,
      exifSegment(orientationTiff(6, "MM")),
      xmpSegment(xmpPacket("")),
      ...extendedXmpSegments(xmpPacket(""), 2).slice(1),
      segment(0xe2, concat(ascii("ICC_PROFILE\0"), [1, 1], new Uint8Array(16))),
      segment(0xe2, concat(ascii("MPF\0"), orientationTiff(1, "MM"))),
      segment(0xe2, ascii("FPXR\0")),
      photoshopSegment("x"),
      ...jumbfSegments(1, jumbfBox(true, ascii("{}")), 100),
      ...jumbfSegments(2, jumbfBox(false, ascii("{}")), 100),
      segment(0xee, concat(ascii("Adobe"), new Uint8Array(7))),
      segment(0xec, ascii("Ducky")),
      segment(0xfe, ascii("a comment")),
    ]);
    const layout = scanJpeg(file);
    expect(layout.complete).toBe(true);
    expect(kinds(layout)).toEqual([
      "soi",
      "jfif",
      "exif",
      "xmp",
      "xmp-extended",
      "xmp-extended",
      "icc",
      "mpf",
      "app-other",
      "photoshop",
      "c2pa",
      "jumbf",
      "adobe",
      "app-other",
      "comment",
      "table",
      "frame",
      "table",
      "table",
      "scan",
      "entropy",
      "eoi",
    ]);
    expectTiling(layout, file.length);
  });

  it("marks APP11 continuation packets by box instance", () => {
    const box = jumbfBox(true, new Uint8Array(250));
    const layout = scanJpeg(jpeg(jumbfSegments(7, box, 100)));
    expect(kinds(layout).filter((kind) => kind === "c2pa")).toHaveLength(3);
  });

  it("includes fill bytes before a marker in the unit", () => {
    const file = jpeg([concat([0xff, 0xff], segment(0xfe, ascii("c")))]);
    const layout = scanJpeg(file);
    expect(layout.complete).toBe(true);
    expect(layout.units[1]).toMatchObject({
      kind: "comment",
      offset: 2,
      dataOffset: 8,
      dataLength: 1,
    });
    expectTiling(layout, file.length);
  });

  it("keeps stuffed bytes and RST markers inside entropy data, and finds markers between scans", () => {
    const at = JPEG_BODY.findIndex((byte, i) => byte === 0xff && JPEG_BODY[i + 1] === 0xda);
    const sos = JPEG_BODY.subarray(at, -2); // SOS header + 1 entropy byte
    const head = JPEG_BODY.subarray(0, at);
    const file = concat(
      [0xff, 0xd8],
      head,
      sos,
      [0xff, 0x00, 0x12, 0xff, 0xd0, 0x34],
      exifSegment(orientationTiff(3, "II")),
      sos,
      [0xff, 0xd9],
    );
    const layout = scanJpeg(file);
    expect(layout.complete).toBe(true);
    const entropy = layout.units.filter((unit) => unit.kind === "entropy");
    expect(entropy.map((unit) => unit.dataLength)).toEqual([7, 1]);
    const exif = layout.units.find((unit) => unit.kind === "exif");
    expect(exif?.afterScan).toBe(true);
    expect(layout.units[1]?.afterScan).toBe(false);
    expect(layout.scanOffset).toBe(layout.units.find((unit) => unit.kind === "scan")?.offset);
    expectTiling(layout, file.length);
  });

  it("records the trailer after EOI", () => {
    const secondary = jpeg([exifSegment(orientationTiff(1, "II"))]);
    const file = mpfJpeg([], secondary);
    const layout = scanJpeg(file);
    expect(layout.complete).toBe(true);
    expect(layout.trailerOffset).toBe(file.length - secondary.length);
    expect(layout.units.at(-1)).toMatchObject({ kind: "trailer", afterScan: true });
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["trailing-data"]);
    expect(scanJpeg(file, layout.trailerOffset ?? 0).complete).toBe(true);
  });

  it.each([
    ["no SOI", new Uint8Array([0xff, 0xd9]), "malformed"],
    ["empty", new Uint8Array(0), "truncated"],
    ["garbage instead of a marker", concat([0xff, 0xd8], [0x00, 0x01]), "malformed"],
    ["0xFF00 in the header", concat([0xff, 0xd8], [0xff, 0x00]), "malformed"],
    ["SOI inside the image", concat([0xff, 0xd8], [0xff, 0xd8]), "malformed"],
    ["segment length 1", concat([0xff, 0xd8], [0xff, 0xe1, 0x00, 0x01]), "malformed"],
    ["segment past the end", concat([0xff, 0xd8], [0xff, 0xe1, 0x00, 0x40, 0x00]), "truncated"],
    ["no EOI", jpeg([]).subarray(0, -2), "truncated"],
    ["fill bytes at the end", concat([0xff, 0xd8], [0xff, 0xff]), "truncated"],
  ])("returns a partial layout for %s", (_name, file, code) => {
    const layout = scanJpeg(file);
    expect(layout.complete).toBe(false);
    expect(layout.warnings.map((warning) => warning.code)).toContain(code);
  });

  it("accepts standalone markers (TEM, RST) in the header", () => {
    const layout = scanJpeg(jpeg([new Uint8Array([0xff, 0x01, 0xff, 0xd3])]));
    expect(layout.complete).toBe(true);
    expect(kinds(layout).slice(1, 3)).toEqual(["other", "restart"]);
  });

  it(`stops after ${MAX_JPEG_UNITS} units`, () => {
    const comment = segment(0xfe, []);
    const file = jpeg(Array.from({ length: MAX_JPEG_UNITS + 5 }, () => comment));
    const layout = scanJpeg(file);
    expect(layout.complete).toBe(false);
    expect(layout.units).toHaveLength(MAX_JPEG_UNITS);
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["limit"]);
  });
});
