// Which error-correction block each data module belongs to (ISO/IEC 18004 §7.5, Table 9).
// A logo hides modules; the code still reads as long as no block has more damaged
// codewords than its Reed-Solomon code corrects. logo.ts counts the damage per block with this map.

import { placementOrder, symbolSize } from "./function-patterns";
import type { EccLevel } from "./matrix";

const LEVEL_INDEX: Record<EccLevel, number> = { L: 0, M: 1, Q: 2, H: 3 };

// Per version 1 to 40, levels L, M, Q, H: the number of blocks, and the error-correction codewords
// of all blocks together (Table 9). Each block of a version and level has the same EC count.
const BLOCKS = [
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 1, 2, 2, 4, 1, 2, 4, 4, 2, 4, 4, 4, 2, 4, 6, 5, 2, 4, 6, 6, 2,
  5, 8, 8, 4, 5, 8, 8, 4, 5, 8, 11, 4, 8, 10, 11, 4, 9, 12, 16, 4, 9, 16, 16, 6, 10, 12, 18, 6, 10,
  17, 16, 6, 11, 16, 19, 6, 13, 18, 21, 7, 14, 21, 25, 8, 16, 20, 25, 8, 17, 23, 25, 9, 17, 23, 34,
  9, 18, 25, 30, 10, 20, 27, 32, 12, 21, 29, 35, 12, 23, 34, 37, 12, 25, 34, 40, 13, 26, 35, 42, 14,
  28, 38, 45, 15, 29, 40, 48, 16, 31, 43, 51, 17, 33, 45, 54, 18, 35, 48, 57, 19, 37, 51, 60, 19,
  38, 53, 63, 20, 40, 56, 66, 21, 43, 59, 70, 22, 45, 62, 74, 24, 47, 65, 77, 25, 49, 68, 81,
];
const EC_TOTAL = [
  7, 10, 13, 17, 10, 16, 22, 28, 15, 26, 36, 44, 20, 36, 52, 64, 26, 48, 72, 88, 36, 64, 96, 112,
  40, 72, 108, 130, 48, 88, 132, 156, 60, 110, 160, 192, 72, 130, 192, 224, 80, 150, 224, 264, 96,
  176, 260, 308, 104, 198, 288, 352, 120, 216, 320, 384, 132, 240, 360, 432, 144, 280, 408, 480,
  168, 308, 448, 532, 180, 338, 504, 588, 196, 364, 546, 650, 224, 416, 600, 700, 224, 442, 644,
  750, 252, 476, 690, 816, 270, 504, 750, 900, 300, 560, 810, 960, 312, 588, 870, 1050, 336, 644,
  952, 1110, 360, 700, 1020, 1200, 390, 728, 1050, 1260, 420, 784, 1140, 1350, 450, 812, 1200, 1440,
  480, 868, 1290, 1530, 510, 924, 1350, 1620, 540, 980, 1440, 1710, 570, 1036, 1530, 1800, 570,
  1064, 1590, 1890, 600, 1120, 1680, 1980, 630, 1204, 1770, 2100, 660, 1260, 1860, 2220, 720, 1316,
  1950, 2310, 750, 1372, 2040, 2430,
];
// Misdecode-protection codewords (Table 9, "p"): spent on detection, not correction.
const PROTECTION: Record<string, number> = { "1L": 3, "1M": 2, "1Q": 1, "1H": 1, "2L": 2, "3L": 1 };

export interface BlockLayout {
  /** Data codewords of each block, in block order (the short blocks first). */
  readonly data: readonly number[];
  /** Error-correction codewords per block. */
  readonly ec: number;
  /** Codewords each block can lose and still be corrected. */
  readonly correctable: number;
  readonly totalCodewords: number;
}

export function blockLayout(version: number, ecc: EccLevel): BlockLayout {
  const at = (version - 1) * 4 + LEVEL_INDEX[ecc];
  const blocks = BLOCKS[at] ?? 1;
  const ecTotal = EC_TOTAL[at] ?? 0;
  const totalCodewords = Math.floor(placementOrder(version).length / 8);
  const dataTotal = totalCodewords - ecTotal;
  const long = dataTotal % blocks;
  const short = Math.floor(dataTotal / blocks);
  const data = Array.from({ length: blocks }, (_, b) => (b < blocks - long ? short : short + 1));
  const ec = ecTotal / blocks;
  const p = PROTECTION[`${version}${ecc}`] ?? 0;
  return { data, ec, correctable: Math.floor((ec - p) / 2), totalCodewords };
}

/** The block of every codeword in transmission order: data interleaved first, then the EC. */
function interleavedBlocks(layout: BlockLayout): Uint16Array {
  const out: number[] = [];
  const longest = Math.max(...layout.data);
  for (let i = 0; i < longest; i++)
    layout.data.forEach((count, b) => {
      if (i < count) out.push(b);
    });
  for (let i = 0; i < layout.ec; i++) for (let b = 0; b < layout.data.length; b++) out.push(b);
  return Uint16Array.from(out);
}

export interface CodewordMap {
  readonly layout: BlockLayout;
  /** Per module (row-major): the codeword index in transmission order, or -1 (function or remainder). */
  readonly codeword: Int32Array;
  /** Per codeword: its block. */
  readonly block: Uint16Array;
}

const maps = new Map<string, CodewordMap>();

export function codewordMap(version: number, ecc: EccLevel): CodewordMap {
  const cached = maps.get(`${version}${ecc}`);
  if (cached) return cached;
  const layout = blockLayout(version, ecc);
  const size = symbolSize(version);
  const codeword = new Int32Array(size * size).fill(-1);
  placementOrder(version).forEach((module, bit) => {
    const index = bit >> 3;
    if (index < layout.totalCodewords) codeword[module] = index;
  });
  const map = { layout, codeword, block: interleavedBlocks(layout) };
  maps.set(`${version}${ecc}`, map);
  return map;
}
