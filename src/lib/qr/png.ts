// The QR code as PNG bytes, written here instead of by a canvas. The
// browser's own canvas encoder was seen to stall for 1 to 7 seconds, and once to never answer, when
// several pages encoded at once, so a download could silently not happen. This writer is plain
// arithmetic and deflate.ts, so it is synchronous, deterministic and needs no browser API but `Blob`.
// Three forms: the plain style is a 1-bit indexed image (the code's two colors);
// rounded shapes add 16 antialiasing levels between them (4-bit indexed); a logo needs true color
// (8-bit RGB). The shapes are the ones the SVG draws (styles.ts), rasterized from their distance.
import { zlib } from "./deflate";
import { clearBox, logoRect, type PlacedLogo } from "./logo";
import { darkRuns, type QrMatrix } from "./matrix";
import { assertColors, type RenderOptions, totalModules } from "./render-svg";
import {
  inPattern,
  isSquare,
  moduleShape,
  moduleVariant,
  patterns,
  type QrStyle,
  SQUARE_STYLE,
  shapeDistance,
} from "./styles";

export { PNG_SIZES } from "./matrix";

/**
 * Pixels per module and the offset of the code inside a `width` px square: the largest whole scale
 * that fits (at least 1) and the margin that centers the code. A whole number of pixels per module
 * keeps edges sharp: no resampling can blur a module into its neighbor.
 */
export function layout(
  matrix: QrMatrix,
  quietZone: number,
  width: number,
): { scale: number; offset: number; side: number } {
  const total = totalModules(matrix, quietZone);
  const scale = Math.max(1, Math.floor(width / total));
  return {
    scale,
    offset: Math.max(0, Math.floor((width - scale * total) / 2)),
    side: Math.max(width, scale * total),
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const u32 = (value: number): number[] => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
];

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  out.set(u32(crc32(out.subarray(4, 8 + data.length))), 8 + data.length);
  return out;
}

interface Image {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: 1 | 4 | 8;
  /** 3 indexed, 2 RGB, 6 RGBA. */
  readonly colorType: 2 | 3 | 6;
  readonly palette?: Uint8Array;
  /** Bytes per pixel for the Sub filter (1 for packed indexed rows). */
  readonly bpp: number;
  readonly rowBytes: number;
  /** Writes row `y` (unfiltered) into `out`. */
  readonly row: (y: number, out: Uint8Array) => void;
}

/**
 * The PNG file. Each row is filtered with Up when it repeats the row above (all zeros, which
 * deflate shrinks to almost nothing), else with Sub for true color and None for indexed rows.
 */
function encode(image: Image): Uint8Array {
  const { rowBytes, bpp } = image;
  const raw = new Uint8Array(image.height * (rowBytes + 1));
  let previous = new Uint8Array(rowBytes);
  let current = new Uint8Array(rowBytes);
  for (let y = 0; y < image.height; y++) {
    image.row(y, current);
    const at = y * (rowBytes + 1);
    let same = y > 0;
    for (let i = 0; same && i < rowBytes; i++) same = current[i] === previous[i];
    if (same) {
      raw[at] = 2; // Up: the row is zeros
    } else if (image.colorType !== 3) {
      raw[at] = 1; // Sub
      for (let i = 0; i < rowBytes; i++)
        raw[at + 1 + i] = ((current[i] ?? 0) - (i >= bpp ? (current[i - bpp] ?? 0) : 0)) & 0xff;
    } else {
      raw.set(current, at + 1);
    }
    [previous, current] = [current, previous];
  }
  const header = new Uint8Array([
    ...u32(image.width),
    ...u32(image.height),
    image.bitDepth,
    image.colorType,
    0,
    0,
    0,
  ]);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    ...(image.palette ? [chunk("PLTE", image.palette)] : []),
    chunk("IDAT", zlib(raw)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const rgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** Antialiasing levels of the styled PNG: index k is k/15 of the way from background to code. */
const LEVELS = 16;

/** Coverage (0 to 255) of a shape in a `w` × `h` px tile, from the signed distance at each pixel center. */
function tile(
  w: number,
  h: number,
  scale: number,
  shapes: readonly Parameters<typeof shapeDistance>[0][],
): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      let best = Number.POSITIVE_INFINITY;
      for (const shape of shapes)
        best = Math.min(best, shapeDistance(shape, (i + 0.5) / scale, (j + 0.5) / scale));
      out[j * w + i] = Math.round(Math.min(1, Math.max(0, 0.5 - best * scale)) * 255);
    }
  }
  return out;
}

/** Per pixel row, the coverage of the code's dark shapes (0 to 255), quiet zone and margin included. */
function coverageRows(matrix: QrMatrix, style: QrStyle, quietZone: number, width: number) {
  const { scale, offset, side } = layout(matrix, quietZone, width);
  const tiles = new Map<number, Uint8Array>();
  const moduleTile = (variant: number) => {
    let t = tiles.get(variant);
    if (!t) {
      t = tile(scale, scale, scale, [{ outer: moduleShape(style.module, variant) }]);
      tiles.set(variant, t);
    }
    return t;
  };
  // Finder and alignment patterns: one tile per pattern size, placed where each sits.
  const placed = patterns(matrix, style);
  const patternTiles = new Map<number, Uint8Array>();
  for (const pattern of placed)
    if (!patternTiles.has(pattern.side))
      patternTiles.set(
        pattern.side,
        tile(pattern.side * scale, pattern.side * scale, scale, pattern.shapes),
      );
  const origin = (module: number) => offset + (module + quietZone) * scale;
  // The variant of every module the module style draws, -1 for none.
  const variants = new Int16Array(matrix.size * matrix.size).fill(-1);
  for (let my = 0; my < matrix.size; my++)
    for (let mx = 0; mx < matrix.size; mx++)
      if (matrix.modules[my * matrix.size + mx] === 1 && !inPattern(matrix, mx, my))
        variants[my * matrix.size + mx] = moduleVariant(matrix, style.module, mx, my);
  return {
    side,
    row(y: number, out: Uint8Array): void {
      out.fill(0);
      const my = Math.floor((y - offset) / scale) - quietZone;
      if (y < offset || my < 0 || my >= matrix.size) return;
      const ty = y - origin(my);
      for (let mx = 0; mx < matrix.size; mx++) {
        const variant = variants[my * matrix.size + mx] ?? -1;
        if (variant < 0) continue;
        const t = moduleTile(variant);
        out.set(t.subarray(ty * scale, ty * scale + scale), origin(mx));
      }
      for (const pattern of placed) {
        if (my < pattern.y || my >= pattern.y + pattern.side) continue;
        const side = pattern.side * scale;
        const t = patternTiles.get(pattern.side) ?? new Uint8Array(side * side);
        const py = y - origin(pattern.y);
        out.set(t.subarray(py * side, py * side + side), origin(pattern.x));
      }
    },
  };
}

/** The logo resampled to `w` × `h` px, premultiplied RGBA: box average when shrinking, bilinear when growing. */
function resample(image: PlacedLogo["image"], w: number, h: number): Float32Array {
  const out = new Float32Array(w * h * 4);
  const { rgba, width: sw, height: sh } = image;
  const px = (x: number, y: number, c: number) => {
    const at = (y * sw + x) * 4;
    const alpha = (rgba[at + 3] ?? 0) / 255;
    return c === 3 ? alpha : (rgba[at + c] ?? 0) * alpha;
  };
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const at = (ty * w + tx) * 4;
      if (sw >= w && sh >= h) {
        const x0 = Math.floor((tx * sw) / w);
        const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * sw) / w));
        const y0 = Math.floor((ty * sh) / h);
        const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * sh) / h));
        const count = (x1 - x0) * (y1 - y0);
        for (let c = 0; c < 4; c++) {
          let sum = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += px(x, y, c);
          out[at + c] = sum / count;
        }
      } else {
        const fx = Math.min(sw - 1, Math.max(0, ((tx + 0.5) * sw) / w - 0.5));
        const fy = Math.min(sh - 1, Math.max(0, ((ty + 0.5) * sh) / h - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(sw - 1, x0 + 1);
        const y1 = Math.min(sh - 1, y0 + 1);
        const ax = fx - x0;
        const ay = fy - y0;
        for (let c = 0; c < 4; c++) {
          const top = px(x0, y0, c) * (1 - ax) + px(x1, y0, c) * ax;
          const bottom = px(x0, y1, c) * (1 - ax) + px(x1, y1, c) * ax;
          out[at + c] = top * (1 - ay) + bottom * ay;
        }
      }
    }
  }
  return out;
}

/** 1-bit indexed rows of the plain style, from the dark runs (the R1 writer, unchanged). */
function plainImage(matrix: QrMatrix, options: RenderOptions, width: number): Image {
  const { scale, offset, side } = layout(matrix, options.quietZone, width);
  const rowBytes = Math.ceil(side / 8);
  const moduleRows = new Map<number, Uint8Array>();
  for (const run of darkRuns(matrix)) {
    let row = moduleRows.get(run.y);
    if (!row) {
      row = new Uint8Array(rowBytes);
      moduleRows.set(run.y, row);
    }
    const from = offset + (run.x + options.quietZone) * scale;
    const to = from + run.width * scale;
    for (let x = from; x < to; x++) row[x >> 3] = (row[x >> 3] ?? 0) | (0x80 >> (x & 7));
  }
  return {
    width: side,
    height: side,
    bitDepth: 1,
    colorType: 3,
    palette: new Uint8Array([...rgb(options.background), ...rgb(options.foreground)]),
    bpp: 1,
    rowBytes,
    row(y, out) {
      const moduleRow = Math.floor((y - offset) / scale) - options.quietZone;
      const inside = y >= offset && moduleRow >= 0 && moduleRow < matrix.size;
      const row = inside ? moduleRows.get(moduleRow) : undefined;
      if (row) out.set(row);
      else out.fill(0);
    },
  };
}

/** The PNG file of the code, exactly `width` px square (the code centered on the background). */
export function pngBytes(matrix: QrMatrix, options: RenderOptions, width: number): Uint8Array {
  assertColors(options);
  const style = options.style ?? SQUARE_STYLE;
  const logo = options.logo ?? null;
  const code = logo ? clearBox(matrix, logo.box) : matrix;
  if (!logo && isSquare(style)) return encode(plainImage(code, options, width));

  const coverage = coverageRows(code, style, options.quietZone, width);
  const { side } = coverage;
  const line = new Uint8Array(side);
  const bg = rgb(options.background);
  const fg = rgb(options.foreground);

  if (!logo) {
    const palette = new Uint8Array(LEVELS * 3);
    for (let k = 0; k < LEVELS; k++)
      for (let c = 0; c < 3; c++)
        palette[k * 3 + c] = Math.round(
          (bg[c] ?? 0) + (((fg[c] ?? 0) - (bg[c] ?? 0)) * k) / (LEVELS - 1),
        );
    return encode({
      width: side,
      height: side,
      bitDepth: 4,
      colorType: 3,
      palette,
      bpp: 1,
      rowBytes: Math.ceil(side / 2),
      row(y, out) {
        coverage.row(y, line);
        out.fill(0);
        for (let x = 0; x < side; x++) {
          const level = Math.round(((line[x] ?? 0) * (LEVELS - 1)) / 255);
          out[x >> 1] = (out[x >> 1] ?? 0) | (x & 1 ? level : level << 4);
        }
      },
    });
  }

  // True color: the code's two colors blended by coverage, the logo laid over its cleared box.
  const { scale, offset } = layout(code, options.quietZone, width);
  const rect = logoRect(logo);
  const toPx = (module: number) => offset + (module + options.quietZone) * scale;
  const lx = Math.round(toPx(rect.x));
  const ly = Math.round(toPx(rect.y));
  const lw = Math.max(1, Math.round(toPx(rect.x + rect.w)) - lx);
  const lh = Math.max(1, Math.round(toPx(rect.y + rect.h)) - ly);
  const picture = resample(logo.image, lw, lh);
  return encode({
    width: side,
    height: side,
    bitDepth: 8,
    colorType: 2,
    bpp: 3,
    rowBytes: side * 3,
    row(y, out) {
      coverage.row(y, line);
      for (let x = 0; x < side; x++) {
        const k = (line[x] ?? 0) / 255;
        for (let c = 0; c < 3; c++)
          out[x * 3 + c] = Math.round((bg[c] ?? 0) + ((fg[c] ?? 0) - (bg[c] ?? 0)) * k);
      }
      if (y < ly || y >= ly + lh) return;
      for (let x = 0; x < lw; x++) {
        const at = ((y - ly) * lw + x) * 4;
        const alpha = picture[at + 3] ?? 0;
        if (alpha === 0) continue;
        const o = (lx + x) * 3;
        for (let c = 0; c < 3; c++)
          out[o + c] = Math.round((picture[at + c] ?? 0) + (out[o + c] ?? 0) * (1 - alpha));
      }
    },
  });
}

/** A PNG file of the code, `width` px square. */
export const pngBlob = (matrix: QrMatrix, options: RenderOptions, width: number): Blob =>
  new Blob([pngBytes(matrix, options, width).slice()], { type: "image/png" });

/** A PNG of straight-alpha RGBA pixels: the logo embedded in the SVG, re-encoded without metadata. */
export function rgbaPng(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  return encode({
    width,
    height,
    bitDepth: 8,
    colorType: 6,
    bpp: 4,
    rowBytes: width * 4,
    row(y, out) {
      out.set(rgba.subarray(y * width * 4, (y + 1) * width * 4));
    },
  });
}
