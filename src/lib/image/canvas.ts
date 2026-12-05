// The canvas side of the image pipeline: decode with `createImageBitmap` (upright,
// orientation applied), read pixels and encode through a canvas. One implementation for
// both places it runs: OffscreenCanvas in a Worker, a page canvas in the fallback, which also
// yields between strips so no task runs long. Pixels are read through a canvas
// one strip high, so only the output needs a full-size canvas. Formats the browser can't decode
// (TIFF) come from a decoder hook as pixels.
import { failure, type Outcome } from "../worker/protocol";
import { type CanvasFormat, FORMATS, type FormatId } from "./formats";
import type { Decoded, ImageEnv, ProcessCode } from "./pipeline";
import type { Pixels, Rect, Size } from "./pixels";

type Context2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export interface CanvasKit {
  /** A canvas of this size with a 2D context, or null. */
  create(width: number, height: number): Context2D | null;
  toBlob(context: Context2D, type: string, quality: number | undefined): Promise<Blob | null>;
  /** Present on the main thread: awaited between strips. */
  readonly yieldToMain?: () => Promise<void>;
}

/** Pixels per strip: about 4 MB of RGBA, a few milliseconds to copy. */
const STRIP_PIXELS = 1_000_000;

/** One page decoded by a hook: upright pixels and the file's page count. */
export interface HookDecoded {
  readonly pixels: Pixels;
  readonly pages: number;
}

/** Decodes a format whose row says `decode: "hook"`; in the Worker, or through it from the page. */
export type HookDecoder = (
  file: Blob,
  format: FormatId,
  page: number,
) => Promise<Outcome<HookDecoded, ProcessCode>>;

const rowsPerStrip = (width: number) => Math.max(1, Math.floor(STRIP_PIXELS / width));

/** Gives a canvas's memory back at once instead of at garbage collection. */
function release(context: Context2D): void {
  context.canvas.width = 0;
  context.canvas.height = 0;
}

/**
 * A 2D canvas of the size, or null. Feature test, not a browser check: a canvas past the
 * browser's area or memory limit may be created yet draw nothing, so one pixel in its far corner
 * is drawn and read back.
 */
function testedCanvas(kit: Pick<CanvasKit, "create">, width: number, height: number) {
  try {
    const context = kit.create(width, height);
    if (!context) return null;
    context.fillStyle = "#000";
    context.fillRect(width - 1, height - 1, 1, 1);
    if (context.getImageData(width - 1, height - 1, 1, 1).data[3] === 255) return context;
    release(context);
    return null;
  } catch {
    return null;
  }
}

const tooLarge = (what: string): Outcome<never, ProcessCode> =>
  failure("too-large-for-browser", `no ${what} canvas`);

/** A hook's pixels as a Decoded: reads copy rows, no canvas. */
function fromPixels({ pixels, pages }: HookDecoded): Decoded {
  const { width, height, data } = pixels;
  return {
    width,
    height,
    pages,
    async read(area) {
      if (area.x === 0 && area.y === 0 && area.width === width && area.height === height) {
        return { ok: true, value: pixels };
      }
      const out = new Uint8ClampedArray(area.width * area.height * 4);
      for (let y = 0; y < area.height; y++) {
        const from = ((area.y + y) * width + area.x) * 4;
        out.set(data.subarray(from, from + area.width * 4), y * area.width * 4);
      }
      return { ok: true, value: { data: out, width: area.width, height: area.height } };
    },
    close() {},
  };
}

function decoded(kit: CanvasKit, bitmap: ImageBitmap): Decoded {
  return {
    width: bitmap.width,
    height: bitmap.height,
    pages: 1,
    async read(area: Rect) {
      const { width, height } = area;
      const rows = Math.min(height, rowsPerStrip(width));
      const strip = testedCanvas(kit, width, rows);
      if (!strip) return tooLarge(`${width} × ${rows}`);
      let data: Uint8ClampedArray<ArrayBuffer>;
      try {
        data = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y += rows) {
          const h = Math.min(rows, height - y);
          strip.clearRect(0, 0, width, rows);
          strip.drawImage(bitmap, area.x, area.y + y, width, h, 0, 0, width, h);
          data.set(strip.getImageData(0, 0, width, h).data, y * width * 4);
          await kit.yieldToMain?.();
        }
      } finally {
        release(strip);
      }
      return { ok: true, value: { data, width, height } };
    },
    close: () => bitmap.close(),
  };
}

async function write(
  kit: CanvasKit,
  pixels: Pixels,
  format: CanvasFormat,
  quality: number,
): Promise<Outcome<Blob, ProcessCode>> {
  const { width, height, data } = pixels;
  const context = testedCanvas(kit, width, height);
  if (!context) return tooLarge(`${width} × ${height}`);
  const { mime, lossy } = FORMATS[format];
  try {
    const rows = rowsPerStrip(width);
    for (let y = 0; y < height; y += rows) {
      const h = Math.min(rows, height - y);
      const strip = data.subarray(y * width * 4, (y + h) * width * 4);
      context.putImageData(new ImageData(strip, width, h), 0, y);
      await kit.yieldToMain?.();
    }
    const blob = await kit.toBlob(context, mime, lossy ? quality : undefined);
    if (!blob) return failure("encode-failed", `no ${mime} output`);
    // A canvas that can't write the type returns PNG instead (HTML spec): never pass that on.
    if (blob.type !== mime) return failure("encode-unavailable", `${mime} gave ${blob.type}`);
    return { ok: true, value: blob };
  } catch (error) {
    return failure("encode-failed", String(error));
  } finally {
    release(context);
  }
}

/** Can this kit's canvas write `format`? A 1 × 1 encode, cached per kit. */
function encodeProbe(kit: CanvasKit): (format: CanvasFormat) => Promise<boolean> {
  const cache = new Map<CanvasFormat, Promise<boolean>>();
  return (format) => {
    let probe = cache.get(format);
    if (!probe) {
      const { mime } = FORMATS[format];
      const context = kit.create(1, 1);
      probe = context
        ? kit.toBlob(context, mime, undefined).then(
            (blob) => blob?.type === mime,
            () => false,
          )
        : Promise.resolve(false);
      cache.set(format, probe);
    }
    return probe;
  };
}

export function canvasEnv(
  kit: CanvasKit,
  resize: (pixels: Pixels, to: Size, signal: AbortSignal) => Promise<Pixels>,
  hook?: HookDecoder,
): ImageEnv {
  return {
    async decode(file, format, page) {
      if (FORMATS[format].decode === "hook") {
        if (!hook) return failure("unsupported-format", format);
        const out = await hook(file, format, page);
        return out.ok ? { ok: true, value: fromPixels(out.value) } : out;
      }
      if (page !== 0) return failure("damaged", `no page ${page}`);
      try {
        const bitmap = await createImageBitmap(file, {
          imageOrientation: "from-image",
          premultiplyAlpha: "none",
        });
        return { ok: true, value: decoded(kit, bitmap) };
      } catch {
        return failure("damaged", "the browser could not decode the image");
      }
    },
    canEncode: encodeProbe(kit),
    encode: (pixels, format, quality) => write(kit, pixels, format, quality),
    wrap: (bitmap) => decoded(kit, bitmap),
    resize,
  };
}
