/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isHeic, stripMetadata } from "./strip";
import { stripJpeg } from "./strip-jpeg";
import { stripPng } from "./strip-png";
import { stripWebp } from "./strip-webp";
import { ascii, concat, JFIF, jpeg, png, riffChunk, VP8L, webp } from "./test-builders";

const load = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));

/** An ISO-BMFF `ftyp` box followed by an empty `meta` box. */
function ftyp(major: string, compatible: readonly string[]): Uint8Array {
  const size = 16 + compatible.length * 4;
  const box = concat(
    [0, 0, 0, size],
    ascii("ftyp"),
    ascii(major),
    [0, 0, 0, 0],
    ...compatible.map((brand) => ascii(brand)),
  );
  return concat(box, [0, 0, 0, 8], ascii("meta"));
}

describe("stripMetadata", () => {
  it.each([
    ["jpeg-c2pa.jpg", stripJpeg],
    ["png-c2pa.png", stripPng],
    ["png-exif-xmp-icc.png", stripPng],
    ["webp-exif-xmp-icc.webp", stripWebp],
  ] as const)("dispatches %s by signature to its stripper", (name, stripper) => {
    const bytes = load(name);
    expect(stripMetadata(bytes)).toEqual(stripper(bytes));
  });

  it("ignores names and MIME types: the bytes decide", () => {
    expect(stripMetadata(png([])).ok).toBe(true);
    expect(stripMetadata(jpeg([JFIF])).ok).toBe(true);
    expect(stripMetadata(webp([riffChunk("VP8L", VP8L)])).ok).toBe(true);
  });

  it.each([
    ["empty", new Uint8Array(0)],
    ["GIF", ascii("GIF89a\x01\x00\x01\x00")],
    ["text", ascii("hello, world")],
    ["AVIF", ftyp("avif", ["avif", "mif1", "miaf"])],
    ["MP4", ftyp("isom", ["isom", "mp41"])],
  ])("refuses %s as unsupported-format", (_, bytes) => {
    expect(stripMetadata(bytes)).toMatchObject({ ok: false, code: "unsupported-format" });
  });

  it("returns heic for HEIC input", () => {
    expect(stripMetadata(ftyp("heic", ["mif1", "heic"]))).toMatchObject({
      ok: false,
      code: "heic",
    });
  });

  it("passes a stripper's refusal through", () => {
    const truncated = load("jpeg-c2pa.jpg").subarray(0, 1000);
    expect(stripMetadata(truncated)).toMatchObject({ ok: false, code: "unreadable" });
  });

  it("never throws on random bytes", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed >>> 24;
    };
    for (let i = 0; i < 300; i++) {
      const bytes = Uint8Array.from({ length: 3 + (i % 64) }, random);
      if (i % 3 === 0) bytes.set([0xff, 0xd8, 0xff]);
      expect(() => stripMetadata(bytes)).not.toThrow();
    }
  });
});

describe("isHeic", () => {
  it.each(["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs"])(
    "accepts major brand %s",
    (brand) => {
      expect(isHeic(ftyp(brand, []))).toBe(true);
    },
  );

  it.each(["mif1", "mif2", "msf1"])("accepts structural brand %s with an HEVC brand", (brand) => {
    expect(isHeic(ftyp(brand, ["heic"]))).toBe(true);
    expect(isHeic(ftyp(brand, ["hevc"]))).toBe(true);
  });

  it("rejects structural brands without HEVC, or with AVIF", () => {
    expect(isHeic(ftyp("mif1", ["miaf"]))).toBe(false);
    expect(isHeic(ftyp("mif1", ["heic", "avif"]))).toBe(false);
    expect(isHeic(ftyp("msf1", ["hevc", "avis"]))).toBe(false);
  });

  it("rejects AVIF, JPEG-in-HEIF and non-ftyp data", () => {
    expect(isHeic(ftyp("avif", ["mif1", "heic"]))).toBe(false);
    expect(isHeic(ftyp("jpeg", ["mif1"]))).toBe(false);
    expect(isHeic(ascii("RIFF\0\0\0\0WEBPVP8 "))).toBe(false);
  });

  it("rejects an ftyp box whose size is out of range", () => {
    const bytes = ftyp("heic", []);
    bytes[3] = 0xff;
    expect(isHeic(bytes)).toBe(false);
    expect(isHeic(bytes.subarray(0, 12))).toBe(false);
  });
});
