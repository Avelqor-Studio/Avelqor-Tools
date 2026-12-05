import { describe, expect, it } from "vitest";
import { MAX_CHUNK_UNITS } from "./common";
import { type PngLayout, scanPng } from "./png";
import { ascii, concat, PNG_IDAT, PNG_IEND, PNG_IHDR, png, pngChunk } from "./test-builders";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const types = (layout: PngLayout) => layout.units.map((unit) => `${unit.type}×${unit.count}`);

describe("scanPng", () => {
  it("merges consecutive IDAT chunks into one unit and tiles the file", () => {
    const file = concat(
      SIGNATURE,
      PNG_IHDR,
      PNG_IDAT,
      PNG_IDAT,
      PNG_IDAT,
      pngChunk("tEXt", ascii("k\0v")),
      PNG_IDAT,
      PNG_IEND,
    );
    const layout = scanPng(file);
    expect(layout.complete).toBe(true);
    expect(types(layout)).toEqual([
      "signature×1",
      "IHDR×1",
      "IDAT×3",
      "tEXt×1",
      "IDAT×1",
      "IEND×1",
    ]);
    const run = layout.units[2];
    expect(run).toMatchObject({
      offset: 33,
      end: 33 + 3 * PNG_IDAT.length,
      dataOffset: 41,
      dataLength: 13,
    });
    for (let i = 1; i < layout.units.length; i++) {
      expect(layout.units[i]?.offset).toBe(layout.units[i - 1]?.end);
    }
    expect(layout.iendOffset).toBe(file.length - 12);
  });

  it("records bytes after IEND as a trailer", () => {
    const file = concat(png([]), ascii("junk"));
    const layout = scanPng(file);
    expect(layout.complete).toBe(true);
    expect(layout.units.at(-1)).toMatchObject({ type: "trailer", dataLength: 4, end: file.length });
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["trailing-data"]);
  });

  it.each([
    ["no signature", ascii("GIF89a....."), "malformed"],
    ["short signature", new Uint8Array(SIGNATURE.slice(0, 4)), "truncated"],
    ["first chunk not IHDR", concat(SIGNATURE, PNG_IDAT, PNG_IEND), "malformed"],
    [
      "invalid chunk type",
      concat(SIGNATURE, PNG_IHDR, [0, 0, 0, 0, 0x31, 0x32, 0x33, 0x34, 0, 0, 0, 0]),
      "malformed",
    ],
    [
      "length over 2^31-1",
      concat(SIGNATURE, PNG_IHDR, [0x80, 0, 0, 0], ascii("tEXt")),
      "malformed",
    ],
    [
      "chunk past the end",
      concat(SIGNATURE, PNG_IHDR, [0, 0, 1, 0], ascii("tEXt"), [1, 2]),
      "truncated",
    ],
    ["no IEND", concat(SIGNATURE, PNG_IHDR, PNG_IDAT), "truncated"],
  ])("returns a partial layout for %s", (_name, file, code) => {
    const layout = scanPng(file);
    expect(layout.complete).toBe(false);
    expect(layout.warnings.map((warning) => warning.code)).toContain(code);
  });

  it(`stops after ${MAX_CHUNK_UNITS} units, but merged IDAT runs count once`, () => {
    const text = pngChunk("tEXt", ascii("k\0"));
    const many = png(Array.from({ length: MAX_CHUNK_UNITS }, () => text));
    const layout = scanPng(many);
    expect(layout.complete).toBe(false);
    expect(layout.warnings.map((warning) => warning.code)).toEqual(["limit"]);

    const idat = concat(
      SIGNATURE,
      PNG_IHDR,
      ...Array.from({ length: MAX_CHUNK_UNITS + 10 }, () => PNG_IDAT),
      PNG_IEND,
    );
    const merged = scanPng(idat);
    expect(merged.complete).toBe(true);
    expect(merged.units[2]?.count).toBe(MAX_CHUNK_UNITS + 10);
  });
});
