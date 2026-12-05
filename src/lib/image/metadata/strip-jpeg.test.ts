/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_INPUT_BYTES, MAX_JPEG_UNITS } from "./common";
import { type JpegLayout, scanJpeg } from "./jpeg";
import { ORIENTATION_SEGMENT_BYTES } from "./orientation-exif";
import { readMetadata } from "./read";
import { type StripJpegResult, type StripJpegSuccess, stripJpeg } from "./strip-jpeg";
import {
  ASCII,
  ascii,
  BYTE,
  betweenScans,
  buildTiff,
  concat,
  exifSegment,
  extendedXmpSegments,
  gpsEntries,
  JFIF,
  JPEG_BODY,
  JPEG_BODY_MARKER,
  JPEG_BODY_PROGRESSIVE,
  jpeg,
  jumbfBox,
  jumbfSegments,
  LONG,
  mpfJpeg,
  orientationTiff,
  photoshopSegment,
  SHORT,
  segment,
  xmpPacket,
  xmpSegment,
} from "./test-builders";

type Unit = JpegLayout["units"][number];

const KEPT_KINDS = new Set(["soi", "jfif", "exif", "icc", "adobe", "frame", "table", "scan"]);
const IMAGE_KINDS = new Set(["frame", "table", "scan", "entropy", "restart", "other", "eoi"]);
const slice = (bytes: Uint8Array, unit: Unit) => bytes.subarray(unit.offset, unit.end);

/** First index where the byte arrays differ, or -1 (much faster than toEqual on large arrays). */
function mismatch(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Math.min(a.length, b.length);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
  return -1;
}

function expectSameList(a: readonly Uint8Array[], b: readonly Uint8Array[]): void {
  expect(a.length).toBe(b.length);
  for (const [i, part] of a.entries()) expect(mismatch(part, b[i] ?? new Uint8Array())).toBe(-1);
}

/** Bytes from the first SOS to the end of EOI, keeping only units a decoder needs. */
function imageData(bytes: Uint8Array): Uint8Array {
  const layout = scanJpeg(bytes);
  const scan = layout.scanOffset ?? 0;
  return concat(
    ...layout.units
      .filter((unit) => unit.offset >= scan && IMAGE_KINDS.has(unit.kind))
      .map((unit) => slice(bytes, unit)),
  );
}

const ICC = segment(0xe2, concat(ascii("ICC_PROFILE\0"), [1, 1], new Uint8Array(64).fill(7)));
const ADOBE = segment(0xee, concat(ascii("Adobe"), [0, 100, 0, 0, 0, 0, 1]));

function expectOk(result: StripJpegResult): StripJpegSuccess {
  if (!result.ok) throw new Error(`refused: ${result.code} at ${result.offset}: ${result.detail}`);
  return result;
}

/**
 * Strips `input` and checks the output: re-read with no metadata left except a minimal
 * Orientation, complete, same image data and tables, sizes add up, and stripping again
 * changes nothing.
 */
function expectClean(input: Uint8Array, orientation: number | null = null): StripJpegSuccess {
  const result = expectOk(stripJpeg(input));
  const out = result.bytes;
  const report = readMetadata(out);
  expect(report.complete).toBe(true);
  expect(report.warnings).toEqual([]);
  expect(report).toMatchObject({
    format: "jpeg",
    xmp: null,
    iptc: false,
    c2pa: null,
    comments: [],
    mpf: false,
    trailer: null,
  });
  if (orientation === null) {
    expect(report.exif).toBeNull();
  } else {
    expect(report.exif).toEqual({
      byteOrder: "MM",
      make: null,
      model: null,
      software: null,
      artist: null,
      copyright: null,
      xpAuthor: null,
      ownerName: null,
      bodySerialNumber: null,
      lensSerialNumber: null,
      imageDescription: null,
      dateTimeOriginal: null,
      offsetTimeOriginal: null,
      dateTimeDigitized: null,
      dateTime: null,
      orientation,
      orientationEntry: { type: SHORT, count: 1, repeated: false },
      gps: null,
      thumbnail: null,
      makerNote: false,
      userComment: false,
    });
  }
  expect(result.orientation.written).toBe(orientation);

  const inLayout = scanJpeg(input);
  const outLayout = scanJpeg(out);
  expect(outLayout.complete).toBe(true);
  expect(outLayout.trailerOffset).toBeNull();
  const before = outLayout.units.filter((unit) => !unit.afterScan && unit.kind !== "scan");
  for (const unit of before) expect(KEPT_KINDS.has(unit.kind)).toBe(true);
  expect(outLayout.units.filter((unit) => unit.kind === "exif")).toHaveLength(orientation ? 1 : 0);
  for (const unit of outLayout.units.filter((u) => u.afterScan)) {
    expect(IMAGE_KINDS.has(unit.kind)).toBe(true);
  }
  // Entropy-coded data unit for unit, then everything a decoder reads from the first SOS on.
  const entropy = (layout: JpegLayout, bytes: Uint8Array) =>
    layout.units.filter((unit) => unit.kind === "entropy").map((unit) => slice(bytes, unit));
  expectSameList(entropy(outLayout, out), entropy(inLayout, input));
  expect(mismatch(imageData(out), imageData(input))).toBe(-1);
  const tables = (layout: JpegLayout, bytes: Uint8Array) =>
    layout.units
      .filter((unit) => unit.kind === "table" || unit.kind === "frame")
      .map((unit) => slice(bytes, unit));
  expectSameList(tables(outLayout, out), tables(inLayout, input));

  const added = result.orientation.written === null ? 0 : ORIENTATION_SEGMENT_BYTES;
  expect(out.length).toBe(input.length - result.removedBytes + added);
  // Stripping again only replaces the Orientation APP1 with an identical one.
  const again = expectOk(stripJpeg(out));
  expect(mismatch(again.bytes, out)).toBe(-1);
  expect(again.removed).toEqual(added ? [{ kind: "exif", segments: 1, bytes: added }] : []);
  return result;
}

const kinds = (bytes: Uint8Array) => scanJpeg(bytes).units.map((unit) => unit.kind);
const removedOf = (result: StripJpegSuccess) =>
  Object.fromEntries(result.removed.map((entry) => [entry.kind, entry.segments]));

describe("stripJpeg: Orientation", () => {
  for (const byteOrder of ["II", "MM"] as const) {
    it.each([1, 2, 3, 4, 5, 6, 7, 8])(`keeps Orientation %i (${byteOrder})`, (value) => {
      const input = jpeg(
        [JFIF, exifSegment(orientationTiff(value, byteOrder)), ICC],
        undefined,
        JPEG_BODY_MARKER,
      );
      const result = expectClean(input, value === 1 ? null : value);
      expect(result.orientation).toEqual({
        input: value,
        written: value === 1 ? null : value,
        source: "exif",
      });
      const expected = ["soi", "jfif", ...(value === 1 ? [] : ["exif"]), "icc", "table", "frame"];
      expect(kinds(result.bytes).slice(0, expected.length)).toEqual(expected);
      expect(removedOf(result)).toEqual({ exif: 1 });
    });
  }

  it.each([0, 9, 65535])("writes no APP1 for Orientation %i", (value) => {
    const result = expectClean(jpeg([JFIF, exifSegment(orientationTiff(value, "MM"))]));
    expect(result.orientation).toEqual({ input: value, written: null, source: "invalid" });
  });

  it.each([
    ["LONG", { tag: 0x0112, type: LONG, value: [6] }],
    ["BYTE", { tag: 0x0112, type: BYTE, value: [6] }],
    ["SHORT with count 2", { tag: 0x0112, type: SHORT, value: [6, 6] }],
  ])("ignores Orientation stored as %s, as browsers do", (_name, entry) => {
    const input = jpeg([exifSegment(buildTiff({ byteOrder: "II", ifd0: [entry] }))]);
    const result = expectClean(input);
    expect(result.orientation).toEqual({ input: 6, written: null, source: "invalid" });
  });

  it("writes nothing when EXIF has no Orientation or there is no EXIF", () => {
    const noTag = exifSegment(
      buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x010f, type: ASCII, value: "X" }] }),
    );
    expect(expectClean(jpeg([JFIF, noTag])).orientation.source).toBe("none");
    expect(expectClean(jpeg([JFIF])).orientation).toEqual({
      input: null,
      written: null,
      source: "none",
    });
  });

  it("treats a single unreadable EXIF block as having no Orientation", () => {
    const badMagic = exifSegment(concat(ascii("MM"), [0, 43, 0, 0, 0, 8], new Uint8Array(18)));
    const badIfd0 = exifSegment(concat(ascii("MM"), [0, 42, 0, 0, 0x27, 0x0f], new Uint8Array(4)));
    const empty = segment(0xe1, ascii("Exif\0\0"));
    for (const block of [badMagic, badIfd0, empty]) {
      const result = expectClean(jpeg([JFIF, block]));
      expect(result.orientation).toEqual({ input: null, written: null, source: "unreadable" });
    }
  });

  it("uses the first EXIF block when it holds a value, as all three engines do", () => {
    const first3 = [exifSegment(orientationTiff(3, "MM")), exifSegment(orientationTiff(6, "II"))];
    expect(expectClean(jpeg([JFIF, ...first3]), 3).removed).toEqual([
      { kind: "exif", segments: 2, bytes: first3.reduce((sum, s) => sum + s.length, 0) },
    ]);
    const first1 = [exifSegment(orientationTiff(1, "MM")), exifSegment(orientationTiff(6, "MM"))];
    expect(expectClean(jpeg(first1)).orientation.written).toBeNull();
    const firstNone = [segment(0xe1, ascii("Exif\0\0")), exifSegment(orientationTiff(1, "MM"))];
    expect(expectClean(jpeg(firstNone)).orientation.written).toBeNull();
  });

  it("refuses when only a later EXIF block has a value, which only WebKit applies", () => {
    const later6 = exifSegment(orientationTiff(6, "MM"));
    const firsts = [
      segment(0xe1, ascii("Exif\0\0")),
      exifSegment(concat(ascii("MM"), [0, 43, 0, 0, 0, 8], new Uint8Array(18))),
      exifSegment(buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x0112, type: LONG, value: [3] }] })),
      exifSegment(buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x010f, type: ASCII, value: "X" }] })),
    ];
    for (const first of firsts) {
      const input = jpeg([JFIF, first, later6]);
      const result = stripJpeg(input);
      expect(result).toMatchObject({ ok: false, code: "orientation-conflict" });
      expect(result.ok ? null : result.offset).toBe(2 + JFIF.length + first.length);
    }
  });

  it("refuses a repeated Orientation tag, which Firefox reads differently", () => {
    const tiff = buildTiff({
      byteOrder: "II",
      ifd0: [
        { tag: 0x0112, type: SHORT, value: [3] },
        { tag: 0x0112, type: SHORT, value: [6] },
      ],
    });
    expect(stripJpeg(jpeg([exifSegment(tiff)]))).toMatchObject({
      ok: false,
      code: "orientation-conflict",
    });
  });

  it("reads Orientation from an Exif\\0 header with a non-NUL sixth byte, as Chromium and WebKit do", () => {
    const odd = segment(0xe1, concat(ascii("Exif\0\xff"), orientationTiff(6, "MM")));
    const result = expectClean(jpeg([JFIF, odd]), 6);
    expect(removedOf(result)).toEqual({ "other-app": 1 });
  });

  it("ignores EXIF after the first SOS, as browsers do, and removes it", () => {
    const body = betweenScans(JPEG_BODY_PROGRESSIVE, [exifSegment(orientationTiff(6, "MM"))]);
    const result = expectClean(jpeg([JFIF], undefined, body));
    expect(result.orientation.source).toBe("none");
    expect(removedOf(result)).toEqual({ exif: 1 });
  });

  it("places the APP1 right after SOI when there is no APP0", () => {
    const result = expectClean(jpeg([ICC, exifSegment(orientationTiff(8, "II"))]), 8);
    expect(kinds(result.bytes).slice(0, 3)).toEqual(["soi", "exif", "icc"]);
  });
});

describe("stripJpeg: allowlist", () => {
  it("removes every metadata kind and keeps ICC and Adobe byte for byte", () => {
    const exif = exifSegment(
      buildTiff({
        byteOrder: "MM",
        ifd0: [
          { tag: 0x010f, type: ASCII, value: "Avelqor" },
          { tag: 0x0112, type: SHORT, value: [6] },
        ],
        gps: gpsEntries(-33.856783, 151.215297, 5),
        thumbnail: JPEG_BODY.subarray(0, 32),
      }),
    );
    const c2pa = jumbfSegments(1, jumbfBox(true, ascii(`{"a":"${"x".repeat(100)}"}`)), 64);
    const other = jumbfSegments(2, jumbfBox(false, ascii("{}")), 64);
    const input = jpeg(
      [
        JFIF,
        exif,
        xmpSegment(xmpPacket("<exif:GPSLatitude>10,30N</exif:GPSLatitude>")),
        ...extendedXmpSegments(xmpPacket("x".repeat(500)), 3).slice(1),
        ICC,
        segment(0xe2, concat(ascii("FPXR\0"), [0, 1, 2])),
        photoshopSegment("Süleyman İbrahim"),
        ...c2pa,
        ...other,
        ADOBE,
        segment(0xfe, ascii("a comment")),
        segment(0xe3, ascii("Meta\0")),
        segment(0xef, ascii("APP15")),
        segment(0xe0, ascii("AVI1\0\0")),
        segment(0xe0, concat(ascii("JFXX\0"), [0x10], new Uint8Array(32))),
      ],
      concat([0xff, 0xd8, 0xff, 0xd9], ascii("junk")),
      JPEG_BODY_MARKER,
    );
    const result = expectClean(input, 6);
    expect(result.removed.map((entry) => [entry.kind, entry.segments])).toEqual([
      ["exif", 1],
      ["xmp", 1],
      ["xmp-extended", 3],
      ["photoshop", 1],
      ["c2pa", c2pa.length],
      ["jumbf", other.length],
      ["thumbnail", 1],
      ["comment", 1],
      ["other-app", 4],
      ["trailer", 1],
    ]);
    expect(kinds(result.bytes).slice(0, 6)).toEqual([
      "soi",
      "jfif",
      "exif",
      "icc",
      "adobe",
      "table",
    ]);
    const kept = scanJpeg(result.bytes).units;
    const find = (kind: string) => kept.find((unit) => unit.kind === kind);
    const icc = find("icc");
    const adobe = find("adobe");
    expect(icc && slice(result.bytes, icc)).toEqual(ICC);
    expect(adobe && slice(result.bytes, adobe)).toEqual(ADOBE);
    expect(result.bytes.subarray(2, 2 + JFIF.length)).toEqual(JFIF);
  });

  it("removes MPF and the secondary image with its GPS", () => {
    const secondary = jpeg([
      exifSegment(buildTiff({ byteOrder: "II", ifd0: [], gps: gpsEntries(1, 2) })),
    ]);
    const input = mpfJpeg([exifSegment(orientationTiff(1, "MM"))], secondary);
    expect(readMetadata(input).trailer).toMatchObject({ images: 1, gps: true });
    const result = expectClean(input);
    expect(result.removed).toEqual([
      { kind: "exif", segments: 1, bytes: exifSegment(orientationTiff(1, "MM")).length },
      { kind: "mpf", segments: 1, bytes: expect.any(Number) },
      { kind: "trailer", segments: 1, bytes: secondary.length },
    ]);
  });

  it("removes APP and COM segments between progressive scans and keeps their tables", () => {
    const between = [
      exifSegment(orientationTiff(3, "II")),
      photoshopSegment("x"),
      segment(0xfe, ascii("c")),
      ICC,
      ADOBE,
      JFIF,
    ];
    const input = jpeg([JFIF, ICC], undefined, betweenScans(JPEG_BODY_PROGRESSIVE, between));
    const result = expectClean(input);
    expect(removedOf(result)).toEqual({ exif: 1, photoshop: 1, comment: 1, "other-app": 3 });
    expect(result.bytes).toEqual(jpeg([JFIF, ICC], undefined, JPEG_BODY_PROGRESSIVE));
  });

  it("removes the trailer after EOI", () => {
    const result = expectClean(jpeg([JFIF], ascii("junk after EOI")));
    expect(result.removed).toEqual([{ kind: "trailer", segments: 1, bytes: 14 }]);
    expect(result.bytes).toEqual(jpeg([JFIF]));
  });
});

describe("stripJpeg: JFIF and Adobe", () => {
  const jfif = (payload: readonly number[]) => segment(0xe0, concat(ascii("JFIF\0"), payload));
  const CLEAN = [1, 2, 1, 0, 72, 0, 72];

  it("rewrites a JFIF APP0 that carries a thumbnail with a 0×0 thumbnail", () => {
    const withThumb = jfif([...CLEAN, 2, 1, 1, 2, 3, 4, 5, 6]);
    const result = expectClean(jpeg([withThumb]));
    expect(result.bytes.subarray(2, 20)).toEqual(jfif([...CLEAN, 0, 0]));
    expect(result.removed).toEqual([{ kind: "thumbnail", segments: 1, bytes: 6 }]);
  });

  it("rewrites a JFIF APP0 with extra bytes and drops a short one", () => {
    const extra = expectClean(jpeg([jfif([...CLEAN, 0, 0, 9, 9, 9])]));
    expect(extra.bytes.subarray(2, 20)).toEqual(jfif([...CLEAN, 0, 0]));
    expect(extra.removed).toEqual([{ kind: "other-app", segments: 1, bytes: 3 }]);
    const short = expectClean(jpeg([jfif([1, 2])]));
    expect(kinds(short.bytes)[1]).toBe("table");
  });

  it("keeps the first JFIF APP0, moves it to the front and drops the rest", () => {
    const second = jfif([...CLEAN, 1, 1, 0, 0, 0]);
    const result = expectClean(jpeg([ICC, JFIF, second]));
    expect(kinds(result.bytes).slice(0, 3)).toEqual(["soi", "jfif", "icc"]);
    expect(result.bytes.subarray(2, 2 + JFIF.length)).toEqual(JFIF);
    expect(result.removed).toEqual([{ kind: "thumbnail", segments: 1, bytes: second.length }]);
  });

  it("cuts APP14 Adobe to 12 bytes and drops a shorter one", () => {
    const long = segment(0xee, concat(ascii("Adobe"), [0, 100, 0, 0, 0, 0, 1, 0xaa, 0xbb]));
    const result = expectClean(jpeg([JFIF, long]));
    expect(result.bytes.subarray(2 + JFIF.length, 2 + JFIF.length + 16)).toEqual(ADOBE);
    expect(result.removed).toEqual([{ kind: "other-app", segments: 1, bytes: 2 }]);
    const short = expectClean(jpeg([JFIF, segment(0xee, ascii("Adobe\0d"))]));
    expect(kinds(short.bytes)).not.toContain("adobe");
  });
});

describe("stripJpeg: structure", () => {
  const sosEnd = (body: Uint8Array) => {
    const sos = body.findIndex((byte, i) => byte === 0xff && body[i + 1] === 0xda);
    return sos + 2 + ((body[sos + 2] ?? 0) << 8) + (body[sos + 3] ?? 0);
  };

  it("keeps fill bytes before kept markers and drops them with removed segments", () => {
    const input = concat(
      [0xff, 0xd8],
      [0xff, 0xff],
      JFIF,
      [0xff, 0xff, 0xff],
      segment(0xfe, ascii("c")),
      JPEG_BODY,
    );
    const result = expectClean(input);
    expect(result.bytes).toEqual(concat([0xff, 0xd8], [0xff, 0xff], JFIF, JPEG_BODY));
    expect(result.removed).toEqual([{ kind: "comment", segments: 1, bytes: 8 }]);
  });

  it("handles a scan with no entropy-coded bytes", () => {
    const body = concat(JPEG_BODY_MARKER.subarray(0, sosEnd(JPEG_BODY_MARKER)), [0xff, 0xd9]);
    const result = expectClean(jpeg([JFIF, segment(0xfe, ascii("c"))], undefined, body));
    expect(result.bytes).toEqual(jpeg([JFIF], undefined, body));
  });

  it("keeps DNL and refuses a malformed one", () => {
    const end = JPEG_BODY_MARKER.length - 2;
    const withDnl = (dnl: Uint8Array) =>
      jpeg([JFIF], undefined, concat(JPEG_BODY_MARKER.subarray(0, end), dnl, [0xff, 0xd9]));
    expectClean(withDnl(segment(0xdc, [0, 16])));
    expect(stripJpeg(withDnl(segment(0xdc, [0, 16, 0])))).toMatchObject({
      ok: false,
      code: "unsupported-marker",
    });
  });

  it.each([0xc8, 0xde, 0xdf, 0xf0, 0xf7, 0xfd, 0x02, 0xbf])(
    "refuses marker 0xFF%s, which it cannot vet",
    (marker) => {
      const input = jpeg([JFIF, segment(marker, [1, 2, 3])]);
      expect(stripJpeg(input)).toEqual({
        ok: false,
        code: "unsupported-marker",
        offset: 2 + JFIF.length,
        detail: `marker 0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}`,
      });
    },
  );
});

describe("stripJpeg: refusals", () => {
  it("refuses a truncated file, never returning partial output", () => {
    const input = jpeg([JFIF, exifSegment(orientationTiff(6, "MM"))]);
    for (let length = 0; length < input.length; length++) {
      const result = stripJpeg(input.subarray(0, length));
      expect(result).toMatchObject({ ok: false, code: "unreadable" });
      expect("bytes" in result).toBe(false);
    }
  });

  it("refuses a file over the JPEG unit limit", () => {
    const comments = Array.from({ length: MAX_JPEG_UNITS }, () => segment(0xfe, [0x41]));
    expect(stripJpeg(jpeg(comments))).toMatchObject({ ok: false, code: "limit" });
  });

  it("refuses an input over the size limit without scanning it", () => {
    const huge = new Uint8Array(4);
    Object.defineProperty(huge, "byteLength", { value: MAX_INPUT_BYTES + 1 });
    expect(stripJpeg(huge)).toMatchObject({ ok: false, code: "too-large", offset: null });
  });

  it("refuses something that is not a JPEG", () => {
    expect(stripJpeg(ascii("\x89PNG\r\n\x1a\n"))).toMatchObject({
      ok: false,
      code: "unreadable",
      offset: 0,
    });
  });
});

describe("stripJpeg: fixtures", () => {
  it("cleans jpeg-c2pa.jpg (C2PA ×4, EXIF with GPS and thumbnail, ICC)", () => {
    const input = new Uint8Array(readFileSync("tests/fixtures/images/synthetic/jpeg-c2pa.jpg"));
    const before = readMetadata(input);
    const exifUnit = scanJpeg(input).units.find((unit) => unit.kind === "exif");
    const result = expectClean(input);
    expect(result.removed).toEqual([
      { kind: "exif", segments: 1, bytes: exifUnit ? exifUnit.end - exifUnit.offset : 0 },
      { kind: "c2pa", segments: 4, bytes: 232_207 },
    ]);
    expect(kinds(result.bytes).slice(0, 4)).toEqual(["soi", "jfif", "icc", "table"]);
    expect(readMetadata(result.bytes).icc).toBe(before.icc);
  });
});

describe("stripJpeg: hostile input", () => {
  // Deterministic PRNG (mulberry32) so failures reproduce.
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const variants = [
    jpeg(
      [JFIF, exifSegment(orientationTiff(6, "II")), xmpSegment(xmpPacket("")), ICC, ADOBE],
      undefined,
      JPEG_BODY_MARKER,
    ),
    jpeg(
      [JFIF, ...jumbfSegments(1, jumbfBox(true, ascii("{}")), 8), photoshopSegment("x")],
      ascii("trailer"),
    ),
    jpeg(
      [JFIF, ICC],
      undefined,
      betweenScans(JPEG_BODY_PROGRESSIVE, [
        exifSegment(orientationTiff(3, "MM")),
        segment(0xfe, [1]),
      ]),
    ),
  ];

  it("never throws, never hits internal-error, and any output is clean", () => {
    let outputs = 0;
    for (const [v, variant] of variants.entries()) {
      for (let length = 0; length <= variant.length; length++) {
        const result = stripJpeg(variant.subarray(0, length));
        expect(result.ok || result.code !== "internal-error").toBe(true);
      }
      const next = random(v + 1);
      for (let n = 0; n < 500; n++) {
        const bytes = variant.slice();
        for (let k = 1 + Math.floor(next() * 3); k > 0; k--) {
          bytes[Math.floor(next() * bytes.length)] = Math.floor(next() * 256);
        }
        const result = stripJpeg(bytes);
        if (!result.ok) {
          expect(result.code).not.toBe("internal-error");
          continue;
        }
        outputs++;
        const report = readMetadata(result.bytes);
        expect(report.complete).toBe(true);
        expect(report).toMatchObject({
          xmp: null,
          iptc: false,
          c2pa: null,
          comments: [],
          mpf: false,
          trailer: null,
        });
        expect(report.exif === null || report.exif.make === null).toBe(true);
        const again = expectOk(stripJpeg(result.bytes));
        expect(mismatch(again.bytes, result.bytes)).toBe(-1);
      }
    }
    expect(outputs).toBeGreaterThan(100);
  });
});
