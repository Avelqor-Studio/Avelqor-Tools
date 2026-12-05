// The centered logo. A logo hides the
// modules under it, so the code reads only through error correction. The box is placed and sized
// here so that the code always stays correctable:
//   - it never covers a function pattern (finder, timing, alignment, format, version information),
//     so versions with an alignment pattern in the middle (7 to 13, 21 to 27, 35 to 40) and version
//     1 (even the smallest box touches the format information) get no logo at all;
//   - it is never smaller than MIN_BOX: a requested size below it (Small on version 2) is raised
//     to MIN_BOX, which the limits below still apply to;
//   - in every Reed-Solomon block it damages at most MAX_SHARE of the codewords the block corrects,
//     which leaves the rest for print and camera errors.
// `coverage` is that share for the box actually placed; warnings.ts warns above its SAFE_SHARE.
import { codewordMap } from "./codewords";
import { FN, functionPatterns } from "./function-patterns";
import type { QrMatrix } from "./matrix";
import type { LogoSize } from "./options";

export { LOGO_SIZES, type LogoSize } from "./options";

/** The logo box side as a share of the symbol width (quiet zone excluded), before the limits. */
const REQUESTED: Record<LogoSize, number> = { small: 0.18, medium: 0.24, large: 0.3 };
/** A logo may use at most this share of any block's correction budget. */
export const MAX_SHARE = 0.5;
/** A smaller box would show a logo too small to recognize. */
const MIN_BOX = 5;
/** Light margin between the logo and the modules around it, in modules. */
const PADDING = 0.5;

/** The cleared square, in modules of the symbol (quiet zone excluded). */
export interface LogoBox {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export type LogoPlacement =
  | {
      readonly ok: true;
      readonly box: LogoBox;
      readonly coverage: number;
      readonly reduced: boolean;
    }
  | { readonly ok: false; readonly reason: "noRoom" | "noBudget" };

const centered = (matrix: QrMatrix, size: number): LogoBox => {
  const start = (matrix.size - size) / 2;
  return { x: start, y: start, size };
};

function touchesFunction(matrix: QrMatrix, box: LogoBox): boolean {
  const map = functionPatterns(matrix.version);
  for (let y = box.y; y < box.y + box.size; y++)
    for (let x = box.x; x < box.x + box.size; x++)
      if (map[y * matrix.size + x] !== FN.data) return true;
  return false;
}

/** The largest share of a block's correction budget the box uses: 1 means just correctable. */
export function coverage(matrix: QrMatrix, box: LogoBox): number {
  const { layout, codeword, block } = codewordMap(matrix.version, matrix.ecc);
  const touched = new Set<number>();
  for (let y = box.y; y < box.y + box.size; y++) {
    for (let x = box.x; x < box.x + box.size; x++) {
      const index = codeword[y * matrix.size + x] ?? -1;
      if (index >= 0) touched.add(index);
    }
  }
  const perBlock = new Array<number>(layout.data.length).fill(0);
  for (const index of touched) perBlock[block[index] ?? 0] = (perBlock[block[index] ?? 0] ?? 0) + 1;
  const worst = Math.max(...perBlock);
  return layout.correctable > 0
    ? worst / layout.correctable
    : worst > 0
      ? Number.POSITIVE_INFINITY
      : 0;
}

/** Where the logo goes for this code and requested size, or why it cannot go anywhere. */
export function placeLogo(matrix: QrMatrix, size: LogoSize): LogoPlacement {
  // Sides are odd, like the symbol, so the box sits exactly in the middle.
  let side = Math.floor(matrix.size * REQUESTED[size]);
  if (side % 2 === 0) side--;
  side = Math.max(side, MIN_BOX);
  const wanted = side;
  let room = false;
  for (; side >= MIN_BOX; side -= 2) {
    const box = centered(matrix, side);
    if (touchesFunction(matrix, box)) continue;
    room = true;
    const share = coverage(matrix, box);
    if (share <= MAX_SHARE) return { ok: true, box, coverage: share, reduced: side < wanted };
  }
  return { ok: false, reason: room ? "noBudget" : "noRoom" };
}

/** The matrix with every module in the box light. The box never holds a function pattern. */
export function clearBox(matrix: QrMatrix, box: LogoBox): QrMatrix {
  if (touchesFunction(matrix, box)) throw new Error("a logo box may not cover a function pattern");
  const modules = matrix.modules.slice();
  for (let y = box.y; y < box.y + box.size; y++)
    modules.fill(0, y * matrix.size + box.x, y * matrix.size + box.x + box.size);
  return { ...matrix, modules };
}

/** The logo picture, decoded: straight-alpha RGBA, and the same picture as a PNG data URI. */
export interface LogoImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  /** `data:image/png;base64,…`, embedded in the SVG (no external reference). */
  readonly dataUri: string;
}

/** A logo placed on a code: what both renderers draw. */
export interface PlacedLogo {
  readonly box: LogoBox;
  readonly image: LogoImage;
}

/** The picture's rectangle inside the box, in symbol modules: kept in proportion and centered. */
export function logoRect(placed: PlacedLogo): { x: number; y: number; w: number; h: number } {
  const inner = placed.box.size - 2 * PADDING;
  const fit = Math.min(inner / placed.image.width, inner / placed.image.height);
  const w = placed.image.width * fit;
  const h = placed.image.height * fit;
  return {
    x: placed.box.x + PADDING + (inner - w) / 2,
    y: placed.box.y + PADDING + (inner - h) / 2,
    w,
    h,
  };
}
