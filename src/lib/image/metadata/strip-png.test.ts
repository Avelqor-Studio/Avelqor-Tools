/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_CHUNK_UNITS, MAX_INPUT_BYTES, viewOf } from "./common";
import { crc32 } from "./crc32";
import { ORIENTATION_TIFF_BYTES } from "./orientation-exif";
import { type PngLayout, scanPng } from "./png";
import { readMetadata } from "./read";
import { ICC_PROFILE_NAME, type StripPngResult, type StripPngSuccess, stripPng } from "./strip-png";
import {
  actl,
  ascii,
  buildTiff,
  colourPng,
  concat,
  fctl,
  fdat,
  gpsEntries,
  iccpChunk,
  itxt,
  LONG,
  orientApng,
  orientationTiff,
  orientPng,
  PNG_IEND,
  PNG_ORIENT_IDAT,
  PNG_ORIENT_IHDR,
  pngChunk,
  pngIhdr,
  pngOf,
  rgbProfile,
  SHORT,
  xmpPacket,
  zlibStored,
} from "./test-builders";

type Unit = PngLayout["units"][number];

const FIXTURES = "tests/fixtures/images/synthetic";
/** eXIf chunk with the minimal Orientation TIFF: length, type, 26 bytes, CRC. */
const ORIENTATION_CHUNK_BYTES = ORIENTATION_TIFF_BYTES + 12;
const EXIF_INFO_EMPTY = {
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
  orientationEntry: { type: SHORT, count: 1, repeated: false },
  gps: null,
  thumbnail: null,
  makerNote: false,
  userComment: false,
};

const u32 = (n: number) => [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const exif = (tiff: Uint8Array) => pngChunk("eXIf", tiff);
const gama = pngChunk("gAMA", u32(45455));
const chrm = pngChunk("cHRM", new Uint8Array(32).fill(1));
const srgb = pngChunk("sRGB", [0]);
const cicp = pngChunk("cICP", [1, 13, 0, 1]);
const mdcv = pngChunk("mDCV", new Uint8Array(24).fill(2));
const clli = pngChunk("cLLI", new Uint8Array(8).fill(3));
const phys = pngChunk("pHYs", [...u32(2835), ...u32(2835), 1]);
const slice = (bytes: Uint8Array, unit: Unit) => bytes.subarray(unit.offset, unit.end);

function mismatch(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Math.min(a.length, b.length);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
  return -1;
}

const types = (bytes: Uint8Array) =>
  scanPng(bytes)
    .units.filter((unit) => unit.type !== "signature")
    .map((unit) => (unit.count > 1 ? `${unit.type}×${unit.count}` : unit.type));

const chunksOf = (bytes: Uint8Array, type: string) =>
  concat(
    ...scanPng(bytes)
      .units.filter((unit) => unit.type === type)
      .map((unit) => slice(bytes, unit)),
  );

/** Every chunk's CRC matches its type and data. */
function allCrcsValid(bytes: Uint8Array): boolean {
  const view = viewOf(bytes);
  for (let p = 8; p + 12 <= bytes.length; ) {
    const size = view.getUint32(p);
    if (crc32(bytes, p + 4, p + 8 + size) !== view.getUint32(p + 8 + size)) return false;
    p += size + 12;
  }
  return true;
}

function expectOk(result: StripPngResult): StripPngSuccess {
  if (!result.ok) throw new Error(`refused: ${result.code} at ${result.offset}: ${result.detail}`);
  return result;
}

/**
 * Strips `input` and checks the output: re-read with no metadata left except a minimal
 * Orientation, complete, valid CRCs, the same image data, sizes add up, and stripping again
 * changes nothing.
 */
function expectClean(input: Uint8Array, orientation: number | null = null): StripPngSuccess {
  const result = expectOk(stripPng(input));
  const out = result.bytes;
  const report = readMetadata(out);
  expect(report.complete).toBe(true);
  expect(report.warnings).toEqual([]);
  expect(report).toMatchObject({
    format: "png",
    xmp: null,
    iptc: false,
    c2pa: null,
    comments: [],
    pngTime: null,
    trailer: null,
  });
  if (orientation === null) expect(report.exif).toBeNull();
  else expect(report.exif).toEqual({ ...EXIF_INFO_EMPTY, orientation });
  expect(result.orientation.written).toBe(orientation);

  const layout = scanPng(out);
  expect(layout.complete).toBe(true);
  expect(layout.warnings).toEqual([]);
  expect(allCrcsValid(out)).toBe(true);
  expect(mismatch(chunksOf(out, "IDAT"), chunksOf(input, "IDAT"))).toBe(-1);
  expect(types(out)[0]).toBe("IHDR");
  expect(types(out).filter((type) => type === "eXIf")).toHaveLength(orientation ? 1 : 0);
  if (orientation) expect(types(out)[1]).toBe("eXIf");

  const renamed = result.removed.find((entry) => entry.kind === "profile-name")?.segments ?? 0;
  const added = (orientation ? ORIENTATION_CHUNK_BYTES : 0) + renamed * ICC_PROFILE_NAME.length;
  expect(out.length).toBe(input.length - result.removedBytes + added);
  // Stripping again only replaces the Orientation eXIf with an identical one.
  const again = expectOk(stripPng(out));
  expect(mismatch(again.bytes, out)).toBe(-1);
  expect(again.removed).toEqual(
    orientation ? [{ kind: "exif", segments: 1, bytes: ORIENTATION_CHUNK_BYTES }] : [],
  );
  return result;
}

const removedOf = (result: StripPngSuccess) =>
  Object.fromEntries(result.removed.map((entry) => [entry.kind, entry.segments]));

describe("stripPng: Orientation", () => {
  for (const byteOrder of ["II", "MM"] as const) {
    it.each([1, 2, 3, 4, 5, 6, 7, 8])(`keeps Orientation %i (${byteOrder})`, (value) => {
      const input = orientPng([phys, exif(orientationTiff(value, byteOrder))]);
      const written = value === 1 ? null : value;
      const result = expectClean(input, written);
      expect(result.orientation).toEqual({ input: value, written, source: "exif" });
      expect(types(result.bytes)).toEqual(
        written ? ["IHDR", "eXIf", "pHYs", "IDAT", "IEND"] : ["IHDR", "pHYs", "IDAT", "IEND"],
      );
      expect(removedOf(result)).toEqual({ exif: 1 });
    });
  }

  it.each([0, 9, 65535])("writes no eXIf for Orientation %i", (value) => {
    const result = expectClean(orientPng([exif(orientationTiff(value, "MM"))]));
    expect(result.orientation).toEqual({ input: value, written: null, source: "invalid" });
  });

  it("ignores Orientation that is not one SHORT, as Chromium and Firefox do", () => {
    const long = buildTiff({ byteOrder: "MM", ifd0: [{ tag: 0x0112, type: LONG, value: [6] }] });
    const result = expectClean(orientPng([exif(long)]));
    expect(result.orientation).toEqual({ input: 6, written: null, source: "invalid" });
  });

  it("ignores and removes an eXIf after the image data, as every engine does", () => {
    const result = expectClean(orientPng([], [exif(orientationTiff(6, "MM"))]));
    expect(result.orientation.source).toBe("none");
    expect(removedOf(result)).toEqual({ exif: 1 });
  });

  it("treats an eXIf with an Exif\\0\\0 prefix as unreadable, as every engine does", () => {
    const prefixed = concat(ascii("Exif\0\0"), orientationTiff(6, "MM"));
    const result = expectClean(orientPng([exif(prefixed)]));
    expect(result.orientation).toEqual({ input: null, written: null, source: "unreadable" });
  });

  it("uses the first eXIf when it holds a value, as Chromium and Firefox do", () => {
    const first = expectClean(
      orientPng([exif(orientationTiff(6, "MM")), exif(orientationTiff(3, "MM"))]),
      6,
    );
    expect(removedOf(first)).toEqual({ exif: 2 });
    const upright = expectClean(
      orientPng([exif(orientationTiff(1, "MM")), exif(orientationTiff(6, "MM"))]),
    );
    expect(upright.orientation.input).toBe(1);
  });

  it("refuses when only a later eXIf has a value, which only Firefox applies", () => {
    const unreadable = concat(ascii("MM"), [0, 43, 0, 0, 0, 8], new Uint8Array(18));
    const input = orientPng([exif(unreadable), exif(orientationTiff(6, "MM"))]);
    expect(stripPng(input)).toMatchObject({ ok: false, code: "orientation-conflict" });
  });

  it("refuses a repeated Orientation tag (Chromium reads the first, Firefox the last)", () => {
    const repeated = buildTiff({
      byteOrder: "MM",
      ifd0: [
        { tag: 0x0112, type: SHORT, value: [6] },
        { tag: 0x0112, type: SHORT, value: [3] },
      ],
    });
    expect(stripPng(orientPng([exif(repeated)]))).toMatchObject({
      ok: false,
      code: "orientation-conflict",
    });
  });

  it("refuses an eXIf whose CRC fails: engines skip it and apply a later one", () => {
    const bad = exif(orientationTiff(6, "MM"));
    bad[bad.length - 1] = (bad[bad.length - 1] ?? 0) ^ 1;
    const input = orientPng([bad]);
    expect(stripPng(input)).toMatchObject({ ok: false, code: "crc-mismatch", offset: 33 });
  });
});

describe("stripPng: allowlist", () => {
  it("removes every metadata kind and keeps the colour chunks byte for byte", () => {
    const gpsTiff = buildTiff({
      byteOrder: "II",
      ifd0: [{ tag: 0x010f, type: 2, value: "Maker" }],
      gps: gpsEntries(48.8582, 2.2945),
      thumbnail: new Uint8Array(64).fill(9),
    });
    const iccp = iccpChunk(rgbProfile(false));
    const input = orientPng(
      [
        iccp,
        gama,
        chrm,
        cicp,
        mdcv,
        clli,
        phys,
        exif(gpsTiff),
        itxt("XML:com.adobe.xmp", ascii(xmpPacket(""))),
        pngChunk("tEXt", ascii("Comment\0hello")),
        pngChunk("tEXt", ascii("Raw profile type iptc\0\n   4\n1c02")),
        pngChunk("zTXt", concat(ascii("Description\0"), [0], zlibStored(ascii("x")))),
        pngChunk("sBIT", [8]),
        pngChunk("bKGD", [0, 0]),
        pngChunk("sPLT", concat(ascii("p\0"), [8, 0, 0, 0, 0, 0, 0])),
        pngChunk("iDOT", new Uint8Array(28)),
        pngChunk("vpAg", new Uint8Array(9)),
        pngChunk("caBX", new Uint8Array(40)),
      ],
      [
        pngChunk("tIME", [7, 234, 11, 1, 12, 0, 0]),
        pngChunk("tEXt", ascii("Author\0me")),
        pngChunk("prVt", [1, 2, 3]),
      ],
    );
    const result = expectClean(input);
    expect(types(result.bytes)).toEqual([
      "IHDR",
      "iCCP",
      "gAMA",
      "cHRM",
      "cICP",
      "mDCV",
      "cLLI",
      "pHYs",
      "IDAT",
      "IEND",
    ]);
    for (const chunk of [iccp, gama, chrm, cicp, mdcv, clli, phys]) {
      expect(Buffer.from(result.bytes).includes(Buffer.from(chunk))).toBe(true);
    }
    expect(removedOf(result)).toEqual({
      exif: 1,
      xmp: 1,
      iptc: 1,
      comment: 3,
      time: 1,
      c2pa: 1,
      "other-chunk": 6,
    });
    expect(readMetadata(result.bytes).icc).toBe(true);
  });

  it("replaces the iCCP keyword, keeping the compressed profile byte for byte", () => {
    const profile = zlibStored(rgbProfile(false));
    const input = orientPng([
      pngChunk("iCCP", concat(ascii("Jane's Dell U2720Q"), [0, 0], profile)),
    ]);
    const result = expectClean(input);
    const expected = pngChunk("iCCP", concat(ascii(ICC_PROFILE_NAME), [0, 0], profile));
    expect(Buffer.from(result.bytes).includes(Buffer.from(expected))).toBe(true);
    expect(result.removed).toEqual([{ kind: "profile-name", segments: 1, bytes: 18 }]);
  });

  it("drops colour chunks after the image data, which every engine ignores", () => {
    const after = [gama, chrm, srgb, iccpChunk(rgbProfile(true)), cicp, phys];
    for (const chunk of after) {
      const result = expectClean(orientPng([], [chunk]));
      expect(types(result.bytes)).toEqual(["IHDR", "IDAT", "IEND"]);
      expect(removedOf(result)).toEqual({ "other-chunk": 1 });
    }
  });

  it("refuses chunks after the image data that are not allowed or not measurable there", () => {
    const palette = pngChunk("PLTE", [0, 0, 0]);
    for (const chunk of [mdcv, clli, actl(1), pngChunk("tRNS", [0, 0]), palette]) {
      expect(stripPng(orientPng([], [chunk]))).toMatchObject({ ok: false, code: "unreadable" });
    }
  });

  it("keeps PLTE and tRNS of a palette image and drops a truecolour image's suggested PLTE", () => {
    const palette = pngChunk("PLTE", [0, 0, 0, 255, 255, 255]);
    const trns = pngChunk("tRNS", [255, 0]);
    const indexed = pngOf([pngIhdr(1, 1, 8, 3), palette, trns, pngIdatOf([0]), PNG_IEND]);
    expect(types(expectClean(indexed).bytes)).toEqual(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
    const truecolour = colourPng([pngChunk("PLTE", [0, 0, 255])]);
    expect(removedOf(expectClean(truecolour))).toEqual({ "other-chunk": 1 });
  });

  it("checks tRNS and PLTE against the colour type", () => {
    const refused = [
      orientPng([pngChunk("PLTE", [0, 0, 0])]), // grey with a palette
      orientPng([pngChunk("tRNS", [0, 0, 0])]), // grey: 2 bytes
      colourPng([pngChunk("tRNS", [0, 0])]), // RGB: 6 bytes
      pngOf([
        pngIhdr(1, 1, 8, 3),
        pngChunk("PLTE", [0, 0, 0]),
        pngChunk("tRNS", [1, 2]),
        pngIdatOf([0]),
        PNG_IEND,
      ]),
      pngOf([pngIhdr(1, 1, 8, 3), pngIdatOf([0]), PNG_IEND]), // no PLTE
      pngOf([pngIhdr(1, 1, 8, 3), pngChunk("PLTE", [0, 0]), pngIdatOf([0]), PNG_IEND]),
      pngOf([pngIhdr(1, 1, 8, 6), pngChunk("tRNS", [0, 0]), pngIdatOf([0, 0, 0, 0]), PNG_IEND]),
    ];
    for (const input of refused) {
      expect(stripPng(input)).toMatchObject({ ok: false, code: "unreadable" });
    }
    expect(types(expectClean(orientPng([pngChunk("tRNS", [0, 0])])).bytes)).toContain("tRNS");
  });

  it("keeps an APNG's acTL, fcTL and fdAT", () => {
    const input = orientApng([pngChunk("tEXt", ascii("Comment\0x"))]);
    const result = expectClean(input);
    expect(types(result.bytes)).toEqual(["IHDR", "acTL", "fcTL", "IDAT", "fcTL", "fdAT", "IEND"]);
    for (const type of ["acTL", "fcTL", "fdAT"]) {
      expect(mismatch(chunksOf(result.bytes, type), chunksOf(input, type))).toBe(-1);
    }
    expect(removedOf(result)).toEqual({ comment: 1 });
  });

  it("drops fcTL and fdAT when there is no acTL before the image data", () => {
    const input = pngOf([PNG_ORIENT_IHDR, fctl(0), PNG_ORIENT_IDAT, fctl(1), fdat(2), PNG_IEND]);
    const result = expectClean(input);
    expect(types(result.bytes)).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(removedOf(result)).toEqual({ animation: 3 });
  });

  it("refuses fdAT before the image data and an fcTL of the wrong size", () => {
    const early = pngOf([PNG_ORIENT_IHDR, actl(2), fdat(0), PNG_ORIENT_IDAT, PNG_IEND]);
    const short = pngOf([
      PNG_ORIENT_IHDR,
      actl(1),
      pngChunk("fcTL", [0]),
      PNG_ORIENT_IDAT,
      PNG_IEND,
    ]);
    for (const input of [early, short]) {
      expect(stripPng(input)).toMatchObject({ ok: false, code: "unreadable" });
    }
  });

  it("removes the trailer after IEND", () => {
    const result = expectClean(concat(orientPng([]), ascii("trailing")));
    expect(result.removed).toEqual([{ kind: "trailer", segments: 1, bytes: 8 }]);
  });

  it("keeps a run of IDAT chunks with every CRC checked", () => {
    const split = (chunk: Uint8Array) => {
      const data = chunk.subarray(8, chunk.length - 4);
      return [pngChunk("IDAT", data.subarray(0, 10)), pngChunk("IDAT", data.subarray(10))];
    };
    const input = pngOf([PNG_ORIENT_IHDR, ...split(PNG_ORIENT_IDAT), PNG_IEND]);
    expect(types(expectClean(input).bytes)).toEqual(["IHDR", "IDAT×2", "IEND"]);
    const bad = input.slice();
    const secondCrc = 8 + 25 + 22 + 8 + (PNG_ORIENT_IDAT.length - 12 - 10);
    bad[secondCrc] = (bad[secondCrc] ?? 0) ^ 1;
    expect(stripPng(bad)).toMatchObject({ ok: false, code: "crc-mismatch", offset: 55 });
  });
});

function pngIdatOf(samples: readonly number[]): Uint8Array {
  return pngChunk("IDAT", zlibStored(Uint8Array.from([0, ...samples])));
}

describe("stripPng: refusals", () => {
  it("refuses a truncated file, never returning partial output", () => {
    const input = orientPng([gama, exif(orientationTiff(6, "MM"))]);
    for (let length = 0; length < input.length; length++) {
      const result = stripPng(input.subarray(0, length));
      expect(result).toMatchObject({ ok: false, code: "unreadable" });
      expect("bytes" in result).toBe(false);
    }
  });

  it("refuses a kept chunk whose CRC does not match, and ignores a removed one's", () => {
    for (const [i, chunk] of [PNG_ORIENT_IHDR, gama, PNG_ORIENT_IDAT, PNG_IEND].entries()) {
      const bad = chunk.slice();
      bad[bad.length - 1] = (bad[bad.length - 1] ?? 0) ^ 0x80;
      const parts = [PNG_ORIENT_IHDR, gama, PNG_ORIENT_IDAT, PNG_IEND];
      parts[i] = bad;
      expect(stripPng(pngOf(parts))).toMatchObject({ ok: false, code: "crc-mismatch" });
    }
    const text = pngChunk("tEXt", ascii("Comment\0x"));
    text[text.length - 1] = (text[text.length - 1] ?? 0) ^ 1;
    expect(removedOf(expectClean(orientPng([text])))).toEqual({ comment: 1 });
  });

  it("refuses an unknown critical chunk", () => {
    expect(stripPng(orientPng([pngChunk("ZZZZ", [1])]))).toMatchObject({
      ok: false,
      code: "unsupported-chunk",
      detail: "unknown critical chunk ZZZZ",
    });
  });

  it("refuses a second single chunk, a wrong fixed length and split IDAT runs", () => {
    const refused = [
      orientPng([gama, gama]),
      orientPng([iccpChunk(rgbProfile(false)), iccpChunk(rgbProfile(true))]),
      orientPng([pngChunk("gAMA", [0, 1, 0])]),
      orientPng([pngChunk("pHYs", new Uint8Array(10))]),
      orientPng([], [pngChunk("tEXt", ascii("k\0v")), PNG_ORIENT_IDAT]),
      pngOf([PNG_ORIENT_IHDR, PNG_ORIENT_IHDR, PNG_ORIENT_IDAT, PNG_IEND]),
      pngOf([PNG_ORIENT_IHDR, PNG_IEND]),
      orientPng([pngChunk("iCCP", concat(ascii("ICC Profile"), [0, 1], [0]))]),
      orientPng([pngChunk("iCCP", concat([0, 0], [1, 2]))]),
      pngOf([PNG_ORIENT_IHDR, PNG_ORIENT_IDAT, pngChunk("IEND", [0]), PNG_IEND]),
    ];
    for (const input of refused) {
      const result = stripPng(input);
      expect(result.ok).toBe(false);
      expect(result.ok ? null : result.code).toBe("unreadable");
    }
  });

  it("refuses a file over the PNG unit limit", () => {
    const text = pngChunk("tEXt", ascii("k\0v"));
    const input = orientPng(Array.from({ length: MAX_CHUNK_UNITS }, () => text));
    expect(stripPng(input)).toMatchObject({ ok: false, code: "limit" });
  });

  it("refuses an input over the size limit without scanning it", () => {
    const huge = new Uint8Array(4);
    Object.defineProperty(huge, "byteLength", { value: MAX_INPUT_BYTES + 1 });
    expect(stripPng(huge)).toMatchObject({ ok: false, code: "too-large", offset: null });
  });

  it("refuses something that is not a PNG", () => {
    expect(stripPng(ascii("RIFF\0\0\0\0WEBP"))).toMatchObject({ ok: false, code: "unreadable" });
  });
});

describe("stripPng: fixtures", () => {
  it("cleans png-exif-xmp-icc.png (EXIF with GPS, XMP, text, tIME after IDAT)", () => {
    const input = new Uint8Array(readFileSync(`${FIXTURES}/png-exif-xmp-icc.png`));
    const result = expectClean(input);
    expect(types(result.bytes)).toEqual(["IHDR", "iCCP", "gAMA", "cHRM", "pHYs", "IDAT×2", "IEND"]);
    expect(removedOf(result)).toEqual({ exif: 1, xmp: 1, comment: 2, time: 1 });
    expect(readMetadata(result.bytes).icc).toBe(true);
  });

  it("cleans png-c2pa.png (caBX)", () => {
    const input = new Uint8Array(readFileSync(`${FIXTURES}/png-c2pa.png`));
    const caBX = scanPng(input).units.find((unit) => unit.type === "caBX");
    const result = expectClean(input);
    expect(result.removed).toEqual([
      { kind: "c2pa", segments: 1, bytes: caBX ? caBX.end - caBX.offset : 0 },
    ]);
    expect(types(result.bytes)).toEqual(["IHDR", "IDAT", "IEND"]);
  });
});

describe("stripPng: hostile input", () => {
  // Deterministic PRNG (mulberry32) so failures reproduce.
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  /** Recomputes every chunk CRC the walk can reach, so mutations get past the CRC check. */
  function fixCrcs(bytes: Uint8Array): void {
    const view = viewOf(bytes);
    for (let p = 8; p + 12 <= bytes.length; ) {
      const size = view.getUint32(p);
      if (size > bytes.length || p + 12 + size > bytes.length) return;
      view.setUint32(p + 8 + size, crc32(bytes, p + 4, p + 8 + size));
      p += size + 12;
    }
  }
  const variants = [
    orientPng(
      [iccpChunk(rgbProfile(false), "x"), gama, phys, exif(orientationTiff(6, "II"))],
      [pngChunk("tEXt", ascii("Comment\0x"))],
    ),
    orientApng([exif(orientationTiff(3, "MM")), itxt("XML:com.adobe.xmp", ascii(xmpPacket("")))]),
    pngOf([
      pngIhdr(1, 1, 8, 3),
      pngChunk("PLTE", [0, 0, 0, 9, 9, 9]),
      pngChunk("tRNS", [0]),
      pngIdatOf([1]),
      pngChunk("caBX", [1, 2, 3]),
      PNG_IEND,
    ]),
  ];

  it("never throws, never hits internal-error, and any output is clean", () => {
    let outputs = 0;
    for (const [v, variant] of variants.entries()) {
      for (let length = 0; length <= variant.length; length++) {
        const result = stripPng(variant.subarray(0, length));
        expect(result.ok || result.code !== "internal-error").toBe(true);
      }
      const next = random(v + 1);
      for (let n = 0; n < 1000; n++) {
        const bytes = variant.slice();
        for (let k = 1 + Math.floor(next() * 3); k > 0; k--) {
          bytes[8 + Math.floor(next() * (bytes.length - 8))] = Math.floor(next() * 256);
        }
        if (n % 2 === 0) fixCrcs(bytes);
        const result = stripPng(bytes);
        if (!result.ok) {
          expect(result.code).not.toBe("internal-error");
          continue;
        }
        outputs++;
        const report = readMetadata(result.bytes);
        expect(report.complete).toBe(true);
        expect(report).toMatchObject({ xmp: null, iptc: false, c2pa: null, comments: [] });
        expect(report.exif === null || report.exif.make === null).toBe(true);
        expect(allCrcsValid(result.bytes)).toBe(true);
        const again = expectOk(stripPng(result.bytes));
        expect(mismatch(again.bytes, result.bytes)).toBe(-1);
      }
    }
    expect(outputs).toBeGreaterThan(100);
  });
});
