// The function-pattern map against known versions, against the `qrcode` package's
// own reserved modules, and the base SVG of versions 1, 2, 7 and 40 as file snapshots. The codeword
// map (codewords.ts) is checked by reading every version and level back out of a real symbol:
// unmask, follow the placement order, de-interleave the blocks, and every block must be a valid
// Reed-Solomon codeword. A wrong block table or placement order cannot pass that.
import { create } from "qrcode/lib/core/qrcode.js";
import { describe, expect, it } from "vitest";
import { blockLayout, codewordMap } from "./codewords";
import {
  alignmentPositions,
  FN,
  finderOrigins,
  functionPatterns,
  placementOrder,
  symbolSize,
} from "./function-patterns";
import { ECC_LEVELS, type EccLevel, type QrMatrix } from "./matrix";
import { renderSvg } from "./render-svg";

const VERSIONS = Array.from({ length: 40 }, (_, i) => i + 1);

function matrixOf(version: number, ecc: EccLevel, text = "A"): QrMatrix {
  const code = create(text, { version, errorCorrectionLevel: ecc });
  return {
    size: code.modules.size,
    version: code.version,
    ecc,
    modules: Uint8Array.from(code.modules.data),
  };
}

const count = (map: Uint8Array, kind: number) => map.filter((value) => value === kind).length;

describe("function patterns", () => {
  it("has the module count and alignment positions of known versions (Annex E)", () => {
    expect([1, 2, 7, 40].map(symbolSize)).toEqual([21, 25, 45, 177]);
    expect(alignmentPositions(1)).toEqual([]);
    expect(alignmentPositions(2)).toEqual([6, 18]);
    expect(alignmentPositions(7)).toEqual([6, 22, 38]);
    expect(alignmentPositions(32)).toEqual([6, 34, 60, 86, 112, 138]);
    expect(alignmentPositions(40)).toEqual([6, 30, 58, 86, 114, 142, 170]);
  });

  it.each([
    [1, 0, 0, 208],
    [2, 1, 0, 359],
    [7, 6, 36, 1568],
    [40, 46, 36, 29648],
  ])(
    "version %i: %i alignment patterns, %i version modules, %i data modules",
    (version, alignments, versionModules, data) => {
      const map = functionPatterns(version);
      const size = symbolSize(version);
      expect(map.length).toBe(size * size);
      expect(count(map, FN.alignment)).toBe(alignments * 25);
      expect(count(map, FN.version)).toBe(versionModules);
      expect(count(map, FN.format)).toBe(30);
      expect(count(map, FN.dark)).toBe(1);
      expect(count(map, FN.timing)).toBe(2 * (size - 16) - timingInAlignment(version));
      expect(count(map, FN.data)).toBe(data);
      expect(placementOrder(version).length).toBe(data);
      // The finders and their separators: three 8 × 8 corners.
      for (const [ox, oy] of finderOrigins(size)) {
        for (let dy = 0; dy < 7; dy++)
          for (let dx = 0; dx < 7; dx++) expect(map[(oy + dy) * size + ox + dx]).toBe(FN.finder);
      }
      expect(count(map, FN.finder)).toBe(3 * 64);
      expect(map[(size - 8) * size + 8]).toBe(FN.dark);
    },
  );

  it("matches the modules the qrcode package reserves, for every version", () => {
    for (const version of VERSIONS) {
      const code = create("A", { version, errorCorrectionLevel: "L" });
      const map = functionPatterns(version);
      const reserved = Array.from(code.modules.reservedBit, (bit) => (bit ? 1 : 0));
      expect(
        Array.from(map, (kind) => (kind === FN.data ? 0 : 1)),
        `version ${version}`,
      ).toEqual(reserved);
    }
  });

  it.each([1, 2, 7, 40])("version %i: the base SVG", async (version) => {
    const svg = renderSvg(matrixOf(version, "M", `QR v${version}`), {
      foreground: "#000000",
      background: "#ffffff",
      quietZone: 4,
    });
    expect(svg).toContain(`viewBox="0 0 ${symbolSize(version) + 8} ${symbolSize(version) + 8}"`);
    await expect(svg).toMatchFileSnapshot(`./__snapshots__/base-v${version}.svg`);
  });
});

/** Timing modules that alignment patterns take over (from version 7 on, the middle ones sit on row and column 6). */
function timingInAlignment(version: number): number {
  const centers = alignmentPositions(version);
  // Patterns centered on row 6 (not in a finder corner) cover 5 timing modules each, as do those on column 6.
  return 2 * 5 * Math.max(0, centers.length - 2);
}

// GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255] ?? 0;

/** True when every syndrome of the block (data then EC, highest degree first) is zero. */
function isCodeword(block: number[], ec: number): boolean {
  for (let k = 0; k < ec; k++) {
    let s = 0;
    for (const value of block) s = (s === 0 ? 0 : (EXP[(LOG[s] ?? 0) + k] ?? 0)) ^ value;
    if (s !== 0) return false;
  }
  return true;
}

const MASKS: ((i: number, j: number) => boolean)[] = [
  (i, j) => (i + j) % 2 === 0,
  (i) => i % 2 === 0,
  (_, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
];
const LEVEL_BITS: Record<EccLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

describe("codeword map", () => {
  it("reads every version and level back as valid Reed-Solomon blocks", () => {
    for (const version of VERSIONS) {
      for (const ecc of ECC_LEVELS) {
        const matrix = matrixOf(version, ecc, `v${version}${ecc}`);
        const { size } = matrix;
        // Format information, the copy along column 8 (bit i at row i, i+1 or size-15+i).
        let format = 0;
        for (let i = 0; i < 15; i++) {
          const row = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i;
          format |= (matrix.modules[row * size + 8] ?? 0) << i;
        }
        format ^= 0x5412;
        expect(format >> 13, `${version}${ecc} level`).toBe(LEVEL_BITS[ecc]);
        const mask = MASKS[(format >> 10) & 7] ?? (() => false);

        const { layout, codeword, block } = codewordMap(version, ecc);
        const words = new Array<number>(layout.totalCodewords).fill(0);
        let misplaced = 0;
        placementOrder(version).forEach((module, bit) => {
          const index = bit >> 3;
          if (index >= layout.totalCodewords) return;
          if (codeword[module] !== index) misplaced++;
          const y = Math.floor(module / size);
          const x = module % size;
          const value = (matrix.modules[module] ?? 0) ^ (mask(y, x) ? 1 : 0);
          words[index] = (words[index] ?? 0) | (value << (7 - (bit & 7)));
        });
        expect(misplaced).toBe(0);
        const blocks = layout.data.map(() => [] as number[]);
        words.forEach((value, index) => {
          blocks[block[index] ?? 0]?.push(value);
        });
        blocks.forEach((values, b) => {
          expect(values.length).toBe((layout.data[b] ?? 0) + layout.ec);
          expect(isCodeword(values, layout.ec), `version ${version}${ecc} block ${b}`).toBe(true);
        });
      }
    }
  }, 60_000);

  it("corrects half the EC codewords per block, less the misdecode protection", () => {
    expect(blockLayout(1, "L")).toMatchObject({ data: [19], ec: 7, correctable: 2 });
    expect(blockLayout(1, "H")).toMatchObject({ data: [9], ec: 17, correctable: 8 });
    expect(blockLayout(5, "Q")).toMatchObject({ data: [15, 15, 16, 16], ec: 18, correctable: 9 });
    expect(blockLayout(40, "H").totalCodewords).toBe(3706);
  });
});
