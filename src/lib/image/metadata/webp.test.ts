import { describe, expect, it } from "vitest";
import { MAX_CHUNK_UNITS } from "./common";
import { ascii, concat, riffChunk, VP8L, vp8x, webp } from "./test-builders";
import { scanWebp } from "./webp";

const fourccs = (file: Uint8Array) =>
  scanWebp(file).units.map((unit) => `${unit.fourcc}×${unit.count}`);

describe("scanWebp", () => {
  it("walks chunks with pad bytes, VP8X flags and a trailing C2PA chunk", () => {
    const file = webp([
      vp8x(0x08),
      riffChunk("VP8L", VP8L),
      riffChunk("EXIF", [1, 2, 3]),
      riffChunk("C2PA", [9]),
    ]);
    const layout = scanWebp(file);
    expect(layout.complete).toBe(true);
    expect(layout.riffSize).toBe(file.length - 8);
    expect(layout).toMatchObject({ vp8xFlags: 0x08, vp8xFlagsOffset: 20 });
    expect(
      layout.units.map((unit) => [unit.fourcc, unit.dataLength, unit.end - unit.offset]),
    ).toEqual([
      ["RIFF", 4, 12],
      ["VP8X", 10, 18],
      ["VP8L", 17, 26],
      ["EXIF", 3, 12],
      ["C2PA", 1, 10],
    ]);
    expect(layout.units.at(-1)?.end).toBe(file.length);
  });

  it("merges consecutive ANMF frames", () => {
    const frame = riffChunk("ANMF", new Uint8Array(16));
    expect(
      fourccs(webp([vp8x(0x02), riffChunk("ANIM", new Uint8Array(6)), frame, frame, frame])),
    ).toEqual(["RIFF×1", "VP8X×1", "ANIM×1", "ANMF×3"]);
  });

  it("reports bytes after the RIFF size as a trailer", () => {
    const file = concat(webp([riffChunk("VP8L", VP8L)]), ascii("junk"));
    const layout = scanWebp(file);
    expect(layout.complete).toBe(true);
    expect(layout.units.at(-1)).toMatchObject({ fourcc: "trailer", offset: file.length - 4 });
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["trailing-data"]);
  });

  it("accepts a last chunk without its pad byte, with a warning", () => {
    const file = webp([riffChunk("VP8L", VP8L)]).subarray(0, -1);
    const fixed = concat(file.subarray(0, 4), [file.length - 8, 0, 0, 0], file.subarray(8));
    const layout = scanWebp(fixed);
    expect(layout.complete).toBe(true);
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["nonstandard"]);
  });

  it.each([
    ["no RIFF header", ascii("RIFX\0\0\0\0WEBPxxxx"), "malformed"],
    ["short header", ascii("RIFF\0\0"), "truncated"],
    ["RIFF size below 4", concat(ascii("RIFF"), [2, 0, 0, 0], ascii("WEBP")), "malformed"],
    ["RIFF size past the end", webp([riffChunk("VP8L", VP8L)], 9999), "truncated"],
    ["chunk past the RIFF size", webp([riffChunk("VP8L", VP8L)], 20), "malformed"],
    ["invalid FourCC", webp([concat([0, 1, 2, 3], [0, 0, 0, 0])]), "malformed"],
    ["header crossing the RIFF end", webp([ascii("VP8L")]), "malformed"],
  ])("returns a partial layout for %s", (_name, file, code) => {
    const layout = scanWebp(file);
    expect(layout.complete).toBe(false);
    expect(layout.warnings.map((warning) => warning.code)).toContain(code);
  });

  it(`stops after ${MAX_CHUNK_UNITS} units`, () => {
    const chunk = riffChunk("JUNK", []);
    const layout = scanWebp(webp(Array.from({ length: MAX_CHUNK_UNITS + 1 }, () => chunk)));
    expect(layout.complete).toBe(false);
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["limit"]);
  });
});
