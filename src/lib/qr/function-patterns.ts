// Where the function patterns of a QR symbol sit (ISO/IEC 18004 §6.3): finder
// patterns with their separators, timing, alignment, format and version information, and the dark
// module. Everything else carries data. Finder styles (styles.ts) draw only the finder cells and the
// logo (logo.ts) never clears a cell marked here. Depends on the version alone, so it is computed
// once per version.

export const FN = {
  data: 0,
  finder: 1,
  timing: 2,
  alignment: 3,
  format: 4,
  version: 5,
  dark: 6,
} as const;
type FunctionKind = (typeof FN)[keyof typeof FN];

export const symbolSize = (version: number): number => 17 + 4 * version;

/** Row and column centers of the alignment patterns (Annex E), empty for version 1. */
export function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = symbolSize(version);
  // Version 32 is the one version whose spacing the formula below does not give.
  const step = size === 145 ? 26 : Math.ceil((size - 13) / (2 * count - 2)) * 2;
  const positions = [size - 7];
  for (let i = 1; i < count - 1; i++) positions.push((positions[i - 1] ?? 0) - step);
  positions.push(6);
  return positions.reverse();
}

/** Top-left module of each 7 × 7 finder pattern: top left, top right, bottom left. */
export const finderOrigins = (size: number): readonly (readonly [number, number])[] => [
  [0, 0],
  [size - 7, 0],
  [0, size - 7],
];

/** Centers (x, y) of the alignment patterns, without the three that would overlap a finder. */
export function alignmentCenters(version: number): [number, number][] {
  const positions = alignmentPositions(version);
  const last = positions.length - 1;
  const out: [number, number][] = [];
  positions.forEach((cy, row) => {
    positions.forEach((cx, col) => {
      if ((row === 0 && col === 0) || (row === 0 && col === last) || (row === last && col === 0))
        return;
      out.push([cx, cy]);
    });
  });
  return out;
}

const cache = new Map<number, Uint8Array>();

/** One FunctionKind per module, row-major (`y * size + x`), for `version` 1 to 40. */
export function functionPatterns(version: number): Uint8Array {
  const cached = cache.get(version);
  if (cached) return cached;
  if (!Number.isInteger(version) || version < 1 || version > 40)
    throw new Error("QR version must be 1 to 40");
  const size = symbolSize(version);
  const map = new Uint8Array(size * size);
  const mark = (x: number, y: number, kind: FunctionKind) => {
    if (x >= 0 && y >= 0 && x < size && y < size) map[y * size + x] = kind;
  };

  // Finder patterns and their one-module light separators: an 8 × 8 corner each.
  for (const [ox, oy] of finderOrigins(size)) {
    for (let dy = -1; dy <= 7; dy++)
      for (let dx = -1; dx <= 7; dx++) mark(ox + dx, oy + dy, FN.finder);
  }
  // Timing patterns along row 6 and column 6, between the separators.
  for (let i = 8; i < size - 8; i++) {
    mark(i, 6, FN.timing);
    mark(6, i, FN.timing);
  }
  // Alignment patterns, 5 × 5.
  for (const [cx, cy] of alignmentCenters(version))
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) mark(cx + dx, cy + dy, FN.alignment);
  // Format information: twice, 15 modules each, skipping the timing patterns.
  for (let i = 0; i <= 8; i++) {
    if (i === 6) continue;
    mark(i, 8, FN.format);
    mark(8, i, FN.format);
  }
  for (let i = 0; i < 8; i++) mark(size - 1 - i, 8, FN.format);
  for (let i = 0; i < 7; i++) mark(8, size - 1 - i, FN.format);
  mark(8, size - 8, FN.dark);
  // Version information from version 7: two 6 × 3 blocks next to the top-right and bottom-left finders.
  if (version >= 7) {
    for (let a = 0; a < 6; a++) {
      for (let b = 0; b < 3; b++) {
        mark(size - 11 + b, a, FN.version);
        mark(a, size - 11 + b, FN.version);
      }
    }
  }
  cache.set(version, map);
  return map;
}

/**
 * The data modules in placement order (§7.7.3): two-column strips from the right edge, upward then
 * downward, skipping column 6 and every function pattern. Bit `i` of the interleaved codeword
 * sequence sits at `order[i]` (a row-major index); bits past the last codeword are remainder bits.
 */
export function placementOrder(version: number): Uint32Array {
  const size = symbolSize(version);
  const map = functionPatterns(version);
  const order: number[] = [];
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step;
      for (const x of [right, right - 1])
        if (map[y * size + x] === FN.data) order.push(y * size + x);
    }
    upward = !upward;
  }
  return Uint32Array.from(order);
}
