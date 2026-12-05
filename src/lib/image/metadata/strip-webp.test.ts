/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_CHUNK_UNITS, MAX_INPUT_BYTES, viewOf } from "./common";
import { ORIENTATION_TIFF_BYTES } from "./orientation-exif";
import { readMetadata } from "./read";
import { type StripWebpResult, type StripWebpSuccess, stripWebp } from "./strip-webp";
import {
  ALPH_ORIENT,
  ANIM_ORIENT,
  ANMF_ORIENT,
  ascii,
  buildTiff,
  concat,
  gpsEntries,
  jumbfBox,
  orientationTiff,
  rgbProfile,
  riffChunk,
  SHORT,
  VP8_ORIENT,
  VP8L,
  VP8L_ORIENT,
  vp8x,
  vp8xCanvas,
  webp,
  xmpPacket,
} from "./test-builders";
import { scanWebp, VP8X_EXIF, VP8X_ICC, VP8X_XMP, type WebpLayout } from "./webp";

type Unit = WebpLayout["units"][number];

const FIXTURES = "tests/fixtures/images/synthetic";
const ALPHA = 0x10;
const ANIMATION = 0x02;
const EXIF_CHUNK_BYTES = ORIENTATION_TIFF_BYTES + 8;
const ICC = riffChunk("ICCP", rgbProfile(false));
const LOSSLESS = riffChunk("VP8L", VP8L_ORIENT);
const LOSSY = riffChunk("VP8 ", VP8_ORIENT);
const ALPH = riffChunk("ALPH", ALPH_ORIENT);
const XMP = riffChunk("XMP ", ascii(xmpPacket("")));
const exifChunk = (tiff: Uint8Array) => riffChunk("EXIF", tiff);
const extended = (flags: number, ...chunks: Uint8Array[]) =>
  webp([vp8xCanvas(flags, 24, 16), ...chunks]);
const anmf = (frame: Uint8Array, ...extra: Uint8Array[]) =>
  riffChunk("ANMF", concat(frame, ...extra));

function mismatch(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Math.min(a.length, b.length);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
  return -1;
}

const fourccs = (bytes: Uint8Array) =>
  scanWebp(bytes)
    .units.filter((unit) => unit.fourcc !== "RIFF")
    .map((unit) => (unit.count > 1 ? `${unit.fourcc}×${unit.count}` : unit.fourcc));

const data = (bytes: Uint8Array, unit: Unit) =>
  bytes.subarray(unit.dataOffset, unit.dataOffset + unit.dataLength);

/** The image bitstreams in file order, including those inside ANMF frames. */
function bitstreams(bytes: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  const view = viewOf(bytes);
  for (const unit of scanWebp(bytes).units) {
    if (unit.fourcc === "VP8 " || unit.fourcc === "VP8L" || unit.fourcc === "ALPH") {
      out.push(data(bytes, unit));
    } else if (unit.fourcc === "ANMF") {
      for (let p = unit.offset; p < unit.end; ) {
        const size = view.getUint32(p + 4, true);
        out.push(bytes.subarray(p + 8, p + 24)); // frame header
        for (let q = p + 24; q + 8 <= p + 8 + size; ) {
          const sub = view.getUint32(q + 4, true);
          const fourcc = String.fromCharCode(...bytes.subarray(q, q + 4));
          if (fourcc === "VP8 " || fourcc === "VP8L" || fourcc === "ALPH") {
            out.push(bytes.subarray(q + 8, q + 8 + sub));
          }
          q += 8 + sub + (sub & 1);
        }
        p += 8 + size + (size & 1);
      }
    }
  }
  return out;
}

function expectOk(result: StripWebpResult): StripWebpSuccess {
  if (!result.ok) throw new Error(`refused: ${result.code} at ${result.offset}: ${result.detail}`);
  return result;
}

/**
 * Strips `input` and checks the output: re-read with no metadata left except a minimal
 * Orientation, complete with no warnings (so the VP8X flags match the chunks), every pad byte
 * zero, the RIFF size exact, the same bitstreams, and stripping again changes nothing.
 */
function expectClean(input: Uint8Array, orientation: number | null = null): StripWebpSuccess {
  const result = expectOk(stripWebp(input));
  const out = result.bytes;
  const report = readMetadata(out);
  expect(report.complete).toBe(true);
  expect(report.warnings).toEqual([]);
  expect(report).toMatchObject({ format: "webp", xmp: null, c2pa: null, comments: [] });
  if (orientation === null) {
    expect(report.exif).toBeNull();
  } else {
    expect(report.exif).toMatchObject({
      byteOrder: "MM",
      make: null,
      gps: null,
      thumbnail: null,
      orientation,
      orientationEntry: { type: SHORT, count: 1, repeated: false },
    });
  }
  expect(result.orientation.written).toBe(orientation);

  const layout = scanWebp(out);
  expect(layout.complete).toBe(true);
  expect(layout.riffSize).toBe(out.length - 8);
  expect(layout.units.at(-1)?.fourcc).not.toBe("trailer");
  for (const unit of layout.units) {
    if (unit.dataLength % 2 === 1 && unit.fourcc !== "RIFF") {
      expect(unit.end).toBe(unit.dataOffset + unit.dataLength + 1);
      expect(out[unit.end - 1]).toBe(0);
    }
  }
  const outStreams = bitstreams(out);
  const inStreams = bitstreams(input);
  expect(outStreams.length).toBe(inStreams.length);
  for (const [i, stream] of outStreams.entries()) {
    expect(mismatch(stream, inStreams[i] ?? new Uint8Array())).toBe(-1);
  }
  if (layout.vp8xFlagsOffset !== null) {
    expect((layout.vp8xFlags ?? 0) & ~(ALPHA | ANIMATION | VP8X_ICC | VP8X_EXIF)).toBe(0);
    const before = scanWebp(input);
    const mask = ALPHA | ANIMATION;
    expect((layout.vp8xFlags ?? 0) & mask).toBe((before.vp8xFlags ?? 0) & mask);
    // Canvas size unchanged.
    const canvas = (bytes: Uint8Array, at: number) => bytes.subarray(at + 4, at + 10);
    expect(
      mismatch(canvas(out, layout.vp8xFlagsOffset), canvas(input, before.vp8xFlagsOffset ?? 0)),
    ).toBe(-1);
  }
  const again = expectOk(stripWebp(out));
  expect(mismatch(again.bytes, out)).toBe(-1);
  expect(again.removed).toEqual(
    orientation ? [{ kind: "exif", segments: 1, bytes: EXIF_CHUNK_BYTES }] : [],
  );
  return result;
}

const removedOf = (result: StripWebpSuccess) =>
  Object.fromEntries(result.removed.map((entry) => [entry.kind, entry.segments]));
const flagsOf = (bytes: Uint8Array) => scanWebp(bytes).vp8xFlags;

describe("stripWebp: allowlist", () => {
  it("keeps a simple lossy or lossless file's image chunk only", () => {
    for (const image of [LOSSY, LOSSLESS]) {
      const result = expectClean(webp([image, exifChunk(orientationTiff(6, "MM")), XMP]));
      expect(fourccs(result.bytes)).toEqual([image === LOSSY ? "VP8 " : "VP8L"]);
      expect(removedOf(result)).toEqual({ exif: 1, xmp: 1 });
      expect(result.orientation).toEqual({ input: 6, written: null, source: "exif" });
    }
  });

  it("removes EXIF, XMP, C2PA and unknown chunks and rewrites the VP8X flags", () => {
    const gps = buildTiff({ byteOrder: "MM", ifd0: [], gps: gpsEntries(-22.95, -43.21) });
    const input = extended(
      VP8X_ICC | VP8X_EXIF | VP8X_XMP | ALPHA,
      ICC,
      ALPH,
      LOSSY,
      exifChunk(gps),
      XMP,
      riffChunk("C2PA", jumbfBox(true, ascii("{}"))),
      riffChunk("ABCD", [1, 2, 3]),
    );
    const result = expectClean(input);
    expect(fourccs(result.bytes)).toEqual(["VP8X", "ICCP", "ALPH", "VP8 "]);
    expect(flagsOf(result.bytes)).toBe(VP8X_ICC | ALPHA);
    expect(removedOf(result)).toEqual({ exif: 1, xmp: 1, c2pa: 1, "other-chunk": 1 });
    expect(Buffer.from(result.bytes).includes(Buffer.from(ICC))).toBe(true);
  });

  it("zeroes the reserved VP8X bits and keeps alpha and animation", () => {
    const input = webp([
      riffChunk("VP8X", [0xff, 0xaa, 0xbb, 0xcc, 23, 0, 0, 15, 0, 0]),
      ICC,
      riffChunk("ANIM", ANIM_ORIENT),
      anmf(ANMF_ORIENT[0]),
    ]);
    const result = expectClean(input);
    const out = scanWebp(result.bytes);
    expect(out.vp8xFlags).toBe(VP8X_ICC | ALPHA | ANIMATION);
    const at = out.vp8xFlagsOffset ?? 0;
    expect([...result.bytes.subarray(at + 1, at + 4)]).toEqual([0, 0, 0]);
  });

  it("drops an ICCP while the ICC flag is clear, as every engine ignores it", () => {
    const result = expectClean(extended(0, ICC, LOSSLESS));
    expect(fourccs(result.bytes)).toEqual(["VP8X", "VP8L"]);
    expect(flagsOf(result.bytes)).toBe(0);
    expect(removedOf(result)).toEqual({ "other-chunk": 1 });
  });

  it("clears the ICC flag when there is no ICCP", () => {
    expect(flagsOf(expectClean(extended(VP8X_ICC, LOSSLESS)).bytes)).toBe(0);
  });

  it("refuses an ICCP after the image data (Chromium and Firefox apply it there)", () => {
    expect(stripWebp(extended(VP8X_ICC, LOSSLESS, ICC))).toMatchObject({
      ok: false,
      code: "unreadable",
      detail: "ICCP after the image data",
    });
  });

  it("keeps animation frames and drops unknown chunks inside them", () => {
    const frames = [
      anmf(ANMF_ORIENT[0], riffChunk("ABCD", [9, 9, 9]), riffChunk("EXIF", [1, 2])),
      anmf(ANMF_ORIENT[1]),
    ];
    const input = extended(
      ANIMATION | VP8X_EXIF,
      riffChunk("ANIM", ANIM_ORIENT),
      ...frames,
      exifChunk(orientationTiff(1, "MM")),
    );
    const result = expectClean(input);
    expect(fourccs(result.bytes)).toEqual(["VP8X", "ANIM", "ANMF×2"]);
    expect(removedOf(result)).toEqual({ exif: 2, "other-chunk": 1 });
    expect(result.bytes.length).toBe(input.length - result.removedBytes);
  });

  it("writes a zero pad byte where the input's pad byte is not zero", () => {
    const image = riffChunk("VP8L", VP8L);
    const dirty = image.slice();
    dirty[dirty.length - 1] = 0x7f;
    const result = expectClean(extended(0, dirty));
    expect(mismatch(result.bytes.subarray(30), image)).toBe(-1);
  });

  it("adds the pad byte that the last chunk lacks", () => {
    const image = riffChunk("VP8L", VP8L);
    const unpadded = image.subarray(0, image.length - 1);
    const input = concat(ascii("RIFF"), [0, 0, 0, 0], ascii("WEBP"), unpadded);
    viewOf(input).setUint32(4, input.length - 8, true);
    const result = expectClean(input);
    expect(mismatch(result.bytes.subarray(12), image)).toBe(-1);
  });

  it("removes data after the RIFF size", () => {
    const result = expectClean(concat(webp([LOSSLESS]), ascii("trail")));
    expect(result.removed).toEqual([{ kind: "trailer", segments: 1, bytes: 5 }]);
  });
});

describe("stripWebp: Orientation", () => {
  it.each([2, 3, 4, 5, 6, 7, 8])("writes Orientation %i back as a minimal EXIF", (value) => {
    for (const byteOrder of ["II", "MM"] as const) {
      const input = extended(
        VP8X_EXIF | VP8X_XMP,
        LOSSLESS,
        exifChunk(orientationTiff(value, byteOrder)),
        XMP,
      );
      const result = expectClean(input, value);
      expect(fourccs(result.bytes)).toEqual(["VP8X", "VP8L", "EXIF"]);
      expect(flagsOf(result.bytes)).toBe(VP8X_EXIF);
      expect(result.orientation).toEqual({ input: value, written: value, source: "exif" });
    }
  });

  it("writes nothing for 1, other types, a repeated tag or unreadable EXIF, and never refuses", () => {
    const repeated = buildTiff({
      byteOrder: "MM",
      ifd0: [
        { tag: 0x0112, type: SHORT, value: [6] },
        { tag: 0x0112, type: SHORT, value: [3] },
      ],
    });
    const cases: [Uint8Array, string][] = [
      [orientationTiff(1, "MM"), "exif"],
      [buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x0112, type: 4, value: [6] }] }), "invalid"],
      [repeated, "invalid"],
      [concat(ascii("Exif\0\0"), orientationTiff(6, "MM")), "unreadable"],
    ];
    for (const [tiff, source] of cases) {
      const result = expectClean(extended(VP8X_EXIF, LOSSLESS, exifChunk(tiff)));
      expect(result.orientation.source).toBe(source);
    }
  });

  it("uses only the first EXIF chunk", () => {
    const input = extended(
      VP8X_EXIF,
      LOSSLESS,
      exifChunk(orientationTiff(3, "MM")),
      exifChunk(orientationTiff(6, "MM")),
    );
    expect(expectClean(input, 3).orientation.input).toBe(3);
  });
});

describe("stripWebp: refusals", () => {
  it("refuses a truncated file, never returning partial output", () => {
    const input = extended(
      VP8X_ICC | VP8X_EXIF,
      ICC,
      LOSSLESS,
      exifChunk(orientationTiff(6, "MM")),
    );
    for (let length = 0; length < input.length; length++) {
      const result = stripWebp(input.subarray(0, length));
      expect(result).toMatchObject({ ok: false, code: "unreadable" });
      expect("bytes" in result).toBe(false);
    }
  });

  it("refuses malformed structure", () => {
    const refused = [
      webp([riffChunk("VP8X", new Uint8Array(9)), LOSSLESS]),
      webp([vp8x(0), vp8x(0), LOSSLESS]),
      extended(VP8X_ICC, ICC, ICC, LOSSLESS),
      extended(0, exifChunk(orientationTiff(1, "MM"))),
      webp([XMP, LOSSLESS]),
      webp([]),
      extended(ANIMATION, riffChunk("ANIM", [0, 0, 0]), anmf(ANMF_ORIENT[0])),
      extended(ANIMATION, riffChunk("ANIM", ANIM_ORIENT), riffChunk("ANMF", new Uint8Array(15))),
      extended(ANIMATION, riffChunk("ANIM", ANIM_ORIENT), anmf(ANMF_ORIENT[0].subarray(0, 16))),
      extended(
        ANIMATION,
        riffChunk("ANIM", ANIM_ORIENT),
        anmf(ANMF_ORIENT[0].subarray(0, ANMF_ORIENT[0].length - 3)),
      ),
    ];
    for (const input of refused) {
      expect(stripWebp(input)).toMatchObject({ ok: false, code: "unreadable" });
    }
  });

  it("refuses a file over the RIFF unit limit", () => {
    const unknown = riffChunk("ABCD", []);
    const input = extended(0, LOSSLESS, ...Array.from({ length: MAX_CHUNK_UNITS }, () => unknown));
    expect(stripWebp(input)).toMatchObject({ ok: false, code: "limit" });
  });

  it("refuses an input over the size limit without scanning it", () => {
    const huge = new Uint8Array(4);
    Object.defineProperty(huge, "byteLength", { value: MAX_INPUT_BYTES + 1 });
    expect(stripWebp(huge)).toMatchObject({ ok: false, code: "too-large", offset: null });
  });
});

describe("stripWebp: fixtures", () => {
  it("cleans webp-exif-xmp-icc.webp (EXIF with GPS, XMP with pad byte, ICC)", () => {
    const input = new Uint8Array(readFileSync(`${FIXTURES}/webp-exif-xmp-icc.webp`));
    const result = expectClean(input);
    expect(fourccs(result.bytes)).toEqual(["VP8X", "ICCP", "VP8 "]);
    expect(flagsOf(result.bytes)).toBe(VP8X_ICC);
    expect(result.removed).toEqual([
      { kind: "exif", segments: 1, bytes: 8 + 3338 },
      { kind: "xmp", segments: 1, bytes: 8 + 833 + 1 },
    ]);
    expect(result.bytes.length).toBe(input.length - result.removedBytes);
    expect(readMetadata(result.bytes).icc).toBe(true);
  });
});

describe("stripWebp: hostile input", () => {
  // Deterministic PRNG (mulberry32) so failures reproduce.
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const variants = [
    extended(
      VP8X_ICC | VP8X_EXIF | VP8X_XMP | ALPHA,
      ICC,
      ALPH,
      LOSSY,
      exifChunk(orientationTiff(6, "II")),
      XMP,
    ),
    extended(
      ANIMATION,
      riffChunk("ANIM", ANIM_ORIENT),
      anmf(ANMF_ORIENT[0], riffChunk("ABCD", [1])),
      anmf(ANMF_ORIENT[1]),
      riffChunk("C2PA", [1, 2, 3]),
    ),
    webp([LOSSLESS, exifChunk(orientationTiff(3, "MM"))]),
  ];

  it("never throws, never hits internal-error, and any output is clean", () => {
    let outputs = 0;
    for (const [v, variant] of variants.entries()) {
      for (let length = 0; length <= variant.length; length++) {
        const result = stripWebp(variant.subarray(0, length));
        expect(result.ok || result.code !== "internal-error").toBe(true);
      }
      const next = random(v + 1);
      for (let n = 0; n < 1000; n++) {
        const bytes = variant.slice();
        for (let k = 1 + Math.floor(next() * 3); k > 0; k--) {
          bytes[Math.floor(next() * bytes.length)] = Math.floor(next() * 256);
        }
        const result = stripWebp(bytes);
        if (!result.ok) {
          expect(result.code).not.toBe("internal-error");
          continue;
        }
        outputs++;
        const report = readMetadata(result.bytes);
        expect(report.complete).toBe(true);
        expect(report.warnings).toEqual([]);
        expect(report).toMatchObject({ xmp: null, c2pa: null });
        expect(report.exif === null || report.exif.make === null).toBe(true);
        expect(scanWebp(result.bytes).riffSize).toBe(result.bytes.length - 8);
        const again = expectOk(stripWebp(result.bytes));
        expect(mismatch(again.bytes, result.bytes)).toBe(-1);
      }
    }
    expect(outputs).toBeGreaterThan(100);
  });
});
