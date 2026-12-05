// Module and finder styles: the shapes a code is drawn with, in module
// units, for both outputs. The SVG writes them as path data; the PNG rasterizes the same shapes from
// their signed distance, so both files show one geometry. The three finder patterns are drawn only
// by the finder style, and the alignment patterns as solid rings in the same style: a decoder finds
// both by the 1:1:3:1:1 (finder) and 1:1:1 (alignment) proportions of their rings, which dots would
// break apart. Every other dark module, timing included, takes the module style.
import { alignmentCenters, FN, finderOrigins, functionPatterns } from "./function-patterns";
import { isDark, type QrMatrix } from "./matrix";
import type { FinderStyle, ModuleStyle, QrStyle } from "./options";

export {
  allowedStyle,
  FINDER_STYLES,
  finderPairAllowed,
  isSquare,
  MODULE_STYLES,
  type ModuleStyle,
  type QrStyle,
  SQUARE_STYLE,
} from "./options";

/** A rectangle with a radius per corner (top left, top right, bottom right, bottom left). */
export interface RoundRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: readonly [number, number, number, number];
}

/** A filled shape: a round rectangle, or a ring (the outer one with the inner one cut out). */
export interface Shape {
  readonly outer: RoundRect;
  readonly hole?: RoundRect;
}

const rect = (x: number, y: number, w: number, h: number, radius = 0): RoundRect => ({
  x,
  y,
  w,
  h,
  r: [radius, radius, radius, radius],
});

/** A dot fills 90% of its module: dots stay apart, and a camera still finds each center. */
const DOT_RADIUS = 0.45;

/**
 * Corner radius of the rounded style as a share of the side. Ring, hole and center share it, so
 * they are scaled copies of one shape and the diagonal keeps the 1:1:3:1:1 proportion exactly.
 */
const ROUND = 0.3;

/** A ring of `side` modules with a one-module band, at the origin, in a finder style. */
function ring(style: FinderStyle, side: number): Shape {
  const inner = side - 2;
  if (style === "circle")
    return { outer: rect(0, 0, side, side, side / 2), hole: rect(1, 1, inner, inner, inner / 2) };
  if (style === "rounded")
    return {
      outer: rect(0, 0, side, side, side * ROUND),
      hole: rect(1, 1, inner, inner, inner * ROUND),
    };
  return { outer: rect(0, 0, side, side), hole: rect(1, 1, inner, inner) };
}

/** A filled square of `side` modules at (at, at), in a finder style. */
function eye(style: FinderStyle, at: number, side: number): Shape {
  const radius = style === "circle" ? side / 2 : style === "rounded" ? side * ROUND : 0;
  return { outer: rect(at, at, side, side, radius) };
}

/** A finder (7 × 7 ring, 3 × 3 center) or alignment pattern (5 × 5 ring, 1 × 1 center) placed on the code. */
export interface Pattern {
  /** Top-left module. */
  readonly x: number;
  readonly y: number;
  /** Modules per side: 7 or 5. */
  readonly side: number;
  readonly shapes: readonly Shape[];
}

/** The finder and alignment patterns of a code in a style. */
export function patterns(matrix: QrMatrix, style: QrStyle): Pattern[] {
  const finder = [ring(style.finderOuter, 7), eye(style.finderInner, 2, 3)];
  const alignment = [ring(style.finderOuter, 5), eye(style.finderInner, 2, 1)];
  return [
    ...finderOrigins(matrix.size).map(([x, y]) => ({ x, y, side: 7, shapes: finder })),
    ...alignmentCenters(matrix.version).map(([cx, cy]) => ({
      x: cx - 2,
      y: cy - 2,
      side: 5,
      shapes: alignment,
    })),
  ];
}

/** True for a module inside one of the three 7 × 7 finder patterns. */
export const inFinder = (size: number, x: number, y: number): boolean =>
  (x < 7 && (y < 7 || y >= size - 7)) || (x >= size - 7 && y < 7);

/** True for a module of a finder or alignment pattern: drawn by `patterns`, not by the module style. */
export function inPattern(matrix: QrMatrix, x: number, y: number): boolean {
  return (
    inFinder(matrix.size, x, y) ||
    functionPatterns(matrix.version)[y * matrix.size + x] === FN.alignment
  );
}

/**
 * The shape of the dark module at (x, y), in a unit square at the origin. Rounded modules round a
 * corner only where both neighbors on that corner are light, so touching modules join into one
 * shape with square inner corners. Corner bits: 1 top left, 2 top right, 4 bottom right, 8 bottom left.
 */
export function moduleVariant(matrix: QrMatrix, style: ModuleStyle, x: number, y: number): number {
  if (style !== "rounded") return 0;
  const dark = (dx: number, dy: number) => {
    const nx = x + dx;
    const ny = y + dy;
    return (
      nx >= 0 &&
      ny >= 0 &&
      nx < matrix.size &&
      ny < matrix.size &&
      isDark(matrix, nx, ny) &&
      !inPattern(matrix, nx, ny)
    );
  };
  const up = dark(0, -1);
  const down = dark(0, 1);
  const left = dark(-1, 0);
  const right = dark(1, 0);
  return (
    (!up && !left ? 1 : 0) |
    (!up && !right ? 2 : 0) |
    (!down && !right ? 4 : 0) |
    (!down && !left ? 8 : 0)
  );
}

/** The unit shape of a module style variant (see moduleVariant). */
export function moduleShape(style: ModuleStyle, variant: number): RoundRect {
  if (style === "dots") {
    const d = 2 * DOT_RADIUS;
    return rect(0.5 - DOT_RADIUS, 0.5 - DOT_RADIUS, d, d, DOT_RADIUS);
  }
  const corner = (bit: number) => (variant & bit ? 0.5 : 0);
  return { x: 0, y: 0, w: 1, h: 1, r: [corner(1), corner(2), corner(4), corner(8)] };
}

/** The dark modules the module style draws: all of them but the finder and alignment patterns. */
export function styledModules(
  matrix: QrMatrix,
  style: ModuleStyle,
): { x: number; y: number; variant: number }[] {
  const out: { x: number; y: number; variant: number }[] = [];
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      if (!isDark(matrix, x, y) || inPattern(matrix, x, y)) continue;
      out.push({ x, y, variant: moduleVariant(matrix, style, x, y) });
    }
  }
  return out;
}

/** Signed distance from (px, py) to a round rectangle: negative inside, in the same units. */
function distance(shape: RoundRect, px: number, py: number): number {
  const hw = shape.w / 2;
  const hh = shape.h / 2;
  const dx = px - (shape.x + hw);
  const dy = py - (shape.y + hh);
  const [tl, tr, br, bl] = shape.r;
  const r = dx > 0 ? (dy > 0 ? br : tr) : dy > 0 ? bl : tl;
  const qx = Math.abs(dx) - hw + r;
  const qy = Math.abs(dy) - hh + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

export function shapeDistance(shape: Shape, px: number, py: number): number {
  const outside = distance(shape.outer, px, py);
  return shape.hole ? Math.max(outside, -distance(shape.hole, px, py)) : outside;
}

const n = (value: number): string => String(Math.round(value * 1000) / 1000);

/** SVG path data of a round rectangle moved by (ox, oy), clockwise; `reverse` draws it the other way. */
export function roundRectPath(shape: RoundRect, ox: number, oy: number, reverse = false): string {
  const x = shape.x + ox;
  const y = shape.y + oy;
  const { w, h } = shape;
  const [tl, tr, br, bl] = shape.r;
  if (tl === 0 && tr === 0 && br === 0 && bl === 0) {
    return reverse
      ? `M${n(x)} ${n(y)}v${n(h)}h${n(w)}v${n(-h)}z`
      : `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
  }
  const arc = (r: number, dx: number, dy: number, sweep: number) =>
    r > 0 ? `a${n(r)} ${n(r)} 0 0 ${sweep} ${n(dx)} ${n(dy)}` : "";
  if (!reverse) {
    return (
      `M${n(x + tl)} ${n(y)}h${n(w - tl - tr)}${arc(tr, tr, tr, 1)}v${n(h - tr - br)}` +
      `${arc(br, -br, br, 1)}h${n(-(w - br - bl))}${arc(bl, -bl, -bl, 1)}v${n(-(h - bl - tl))}` +
      `${arc(tl, tl, -tl, 1)}z`
    );
  }
  return (
    `M${n(x + tl)} ${n(y)}${arc(tl, -tl, tl, 0)}v${n(h - tl - bl)}${arc(bl, bl, bl, 0)}` +
    `h${n(w - bl - br)}${arc(br, br, -br, 0)}v${n(-(h - br - tr))}${arc(tr, -tr, -tr, 0)}z`
  );
}

/** SVG path data of a shape moved by (ox, oy); a ring's hole runs the other way (nonzero fill). */
export const shapePath = (shape: Shape, ox: number, oy: number): string =>
  roundRectPath(shape.outer, ox, oy) + (shape.hole ? roundRectPath(shape.hole, ox, oy, true) : "");
