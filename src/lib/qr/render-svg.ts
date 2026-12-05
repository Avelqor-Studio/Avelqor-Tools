// The QR code as a standalone SVG: a `viewBox`, no
// external reference and no script; a logo is embedded as a PNG data URI. The plain style is one
// path of square runs with crisp edges, so the file stays small; other styles are one path of the
// shapes in styles.ts. The island's preview draws the same layers as elements.
import { clearBox, logoRect, type PlacedLogo } from "./logo";
import { darkPath, HEX_COLOR, type QrMatrix, totalModules } from "./matrix";
import {
  inPattern,
  isSquare,
  moduleShape,
  moduleVariant,
  patterns,
  type QrStyle,
  roundRectPath,
  SQUARE_STYLE,
  shapePath,
  styledModules,
} from "./styles";

export { darkPath, totalModules };

export interface RenderOptions {
  /** `#rrggbb` */
  readonly foreground: string;
  /** `#rrggbb` */
  readonly background: string;
  /** Light modules around the code; the standard asks for 4. */
  readonly quietZone: number;
  /** Square modules and finders when left out. */
  readonly style?: QrStyle | undefined;
  /** A placed logo (logo.ts); its box is cleared before drawing. */
  readonly logo?: PlacedLogo | null | undefined;
}

/** What an SVG of the code is made of: one dark path, and the logo picture if there is one. */
export interface SvgLayers {
  readonly total: number;
  /** Square styles keep crisp edges; curves are antialiased. */
  readonly crisp: boolean;
  readonly path: string;
  readonly logo: { href: string; x: number; y: number; w: number; h: number } | null;
}

export function assertColors(options: RenderOptions): void {
  if (!HEX_COLOR.test(options.foreground) || !HEX_COLOR.test(options.background))
    throw new Error("QR colors must be #rrggbb");
}

/** Path data of square runs over the modules the module style draws (finder and alignment patterns excluded). */
function squarePath(matrix: QrMatrix, quietZone: number, skip: (x: number, y: number) => boolean) {
  let d = "";
  for (let y = 0; y < matrix.size; y++) {
    let x = 0;
    while (x < matrix.size) {
      if (matrix.modules[y * matrix.size + x] !== 1 || skip(x, y)) {
        x++;
        continue;
      }
      const start = x;
      while (x < matrix.size && matrix.modules[y * matrix.size + x] === 1 && !skip(x, y)) x++;
      d += `M${start + quietZone} ${y + quietZone}h${x - start}v1h-${x - start}z`;
    }
  }
  return d;
}

export function svgLayers(matrix: QrMatrix, options: RenderOptions): SvgLayers {
  const style = options.style ?? SQUARE_STYLE;
  const code = options.logo ? clearBox(matrix, options.logo.box) : matrix;
  const q = options.quietZone;
  const total = totalModules(code, q);
  const logo = options.logo
    ? (() => {
        const rect = logoRect(options.logo);
        return { href: options.logo.image.dataUri, ...rect, x: rect.x + q, y: rect.y + q };
      })()
    : null;
  if (isSquare(style)) return { total, crisp: true, path: darkPath(code, q), logo };

  // Square modules of the rounded style (no rounded corner) still merge into runs.
  let path =
    style.module === "square"
      ? squarePath(code, q, (x, y) => inPattern(code, x, y))
      : style.module === "rounded"
        ? squarePath(
            code,
            q,
            (x, y) => inPattern(code, x, y) || moduleVariant(code, "rounded", x, y) !== 0,
          )
        : "";
  if (style.module !== "square") {
    for (const { x, y, variant } of styledModules(code, style.module)) {
      if (style.module === "rounded" && variant === 0) continue;
      path += roundRectPath(moduleShape(style.module, variant), x + q, y + q);
    }
  }
  for (const pattern of patterns(code, style))
    for (const shape of pattern.shapes) path += shapePath(shape, pattern.x + q, pattern.y + q);
  return { total, crisp: false, path, logo };
}

const attr = (value: number): string => String(Math.round(value * 1000) / 1000);

export function renderSvg(matrix: QrMatrix, options: RenderOptions): string {
  assertColors(options);
  const layers = svgLayers(matrix, options);
  const { total } = layers;
  const image = layers.logo
    ? `<image href="${layers.logo.href}" x="${attr(layers.logo.x)}" y="${attr(layers.logo.y)}" ` +
      `width="${attr(layers.logo.w)}" height="${attr(layers.logo.h)}"/>`
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" ` +
    `width="${total * 10}" height="${total * 10}"${layers.crisp ? ' shape-rendering="crispEdges"' : ""}>` +
    `<rect width="${total}" height="${total}" fill="${options.background}"/>` +
    `<path fill="${options.foreground}" d="${layers.path}"/>${image}</svg>`
  );
}
