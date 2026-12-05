// The QR matrix from the `qrcode` package's `create()`. Nothing is drawn
// here and nothing leaves the browser: text in, a grid of dark and light modules out.
import { create } from "qrcode/lib/core/qrcode.js";

export const ECC_LEVELS = ["L", "M", "Q", "H"] as const;
export type EccLevel = (typeof ECC_LEVELS)[number];

export interface QrMatrix {
  /** Modules per side, quiet zone not included. */
  readonly size: number;
  readonly version: number;
  readonly ecc: EccLevel;
  /** Row-major, 1 for a dark module. */
  readonly modules: Uint8Array;
}

/** The matrix for `text` (UTF-8), or null when it holds more data than a QR code can. */
export function buildMatrix(text: string, ecc: EccLevel): QrMatrix | null {
  try {
    const code = create(text, { errorCorrectionLevel: ecc });
    return {
      size: code.modules.size,
      version: code.version,
      ecc,
      modules: Uint8Array.from(code.modules.data),
    };
  } catch {
    return null;
  }
}

export const isDark = (matrix: QrMatrix, x: number, y: number): boolean =>
  matrix.modules[y * matrix.size + x] === 1;

/** The dark modules as horizontal runs, top to bottom: the shapes both outputs are drawn from. */
export function darkRuns(matrix: QrMatrix): { x: number; y: number; width: number }[] {
  const runs: { x: number; y: number; width: number }[] = [];
  for (let y = 0; y < matrix.size; y++) {
    let x = 0;
    while (x < matrix.size) {
      if (!isDark(matrix, x, y)) {
        x++;
        continue;
      }
      const start = x;
      while (x < matrix.size && isDark(matrix, x, y)) x++;
      runs.push({ x: start, y, width: x - start });
    }
  }
  return runs;
}

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Total modules per side, quiet zone included. */
export const totalModules = (matrix: QrMatrix, quietZone: number): number =>
  matrix.size + 2 * quietZone;

/** Path data for the dark modules as squares: one `M x y h w v1 h-w z` per horizontal run. */
export function darkPath(matrix: QrMatrix, quietZone: number): string {
  return darkRuns(matrix)
    .map(({ x, y, width }) => `M${x + quietZone} ${y + quietZone}h${width}v1h-${width}z`)
    .join("");
}

/** Requested PNG widths in pixels (256 to 4096, default 1024). */
export const PNG_SIZES = [256, 512, 1024, 2048, 4096] as const;
export type PngSize = (typeof PNG_SIZES)[number];
export const DEFAULT_PNG_SIZE: PngSize = 1024;
