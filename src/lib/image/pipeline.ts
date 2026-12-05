// The shared image pipeline: check → decode (upright) →
// plan → read pixels → resize → encode. Pure orchestration: the canvas work comes from an
// `ImageEnv` (canvas.ts: OffscreenCanvas in a Worker, a page canvas in the fallback), the output
// size from the tool's `plan`. A re-encode carries no EXIF, XMP, IPTC or source ICC profile over;
// the browser converts colors to sRGB when it decodes, and some encoders (Chromium) write their own
// standard sRGB profile.
import { cancelled, failure, type Outcome } from "../worker/protocol";
import { HEADER_BYTES, headerSize } from "./dimensions";
import {
  type CanvasFormat,
  FORMATS,
  type FormatId,
  isCanvasFormat,
  type OutputFormat,
  sniffImage,
} from "./formats";
import { isAnimated } from "./frames";
import { MAX_DECODE_PIXELS, pixelCount, withinDecodeLimit } from "./limits";
import { flattenOnWhite, hasTransparency, type Pixels, type Rect, type Size } from "./pixels";

export type ImageNote =
  /** More pixels than the source part along a side: no detail is added. */
  | "upscaled"
  /** Transparent pixels were filled white for JPG. */
  | "flattened"
  /** "Same as input" could not be written in this browser (WebP): PNG or JPG instead. */
  | "format-changed"
  /** An animated GIF, WebP or AVIF: the browser decodes the first frame only. */
  | "first-frame"
  /** Not square: centered on a transparent square for an ICO. */
  | "padded";

export type ProcessCode =
  /** Not one of the formats the tool takes, by its first bytes; the detail is the FormatId or "other". */
  | "unsupported-format"
  /** HEIC/HEIF: refused, no decoder ships. */
  | "heic-unsupported"
  /** The file could not be read (moved or deleted after it was picked). */
  | "read-failed"
  /** The browser could not decode it (truncated, corrupt). */
  | "damaged"
  /** A variant of the format this tool can't decode (a TIFF compression); the detail names it. */
  | "unsupported-variant"
  /** A multi-page file with more pages than MAX_PAGES. */
  | "too-many-pages"
  /** Above MAX_DECODE_PIXELS. */
  | "too-many-pixels"
  /** This browser could not allocate a canvas of the needed size. */
  | "too-large-for-browser"
  /** No OffscreenCanvas 2D in this Worker: the client falls back to the page. */
  | "canvas-unavailable"
  /** The requested output format can't be written by this browser's canvas. */
  | "encode-unavailable"
  | "encode-failed";

export interface OutputOptions {
  readonly format: OutputFormat | "same";
  /** 0–1, used by lossy formats only. */
  readonly quality: number;
}

/** The output of a tool's plan for one image: the size and the part of the source it shows. */
export interface Plan extends Size {
  readonly crop: Rect | null;
  readonly upscaled: boolean;
}

/** A tool's plan: the output for an upright source of this size, or why there is none. */
export type PlanFn<Params, Code extends string> = (
  source: Size,
  params: Params,
) => Outcome<Plan, Code>;

export interface ProcessJob<Params> {
  readonly file: Blob;
  /** The input formats the tool takes; anything else is `unsupported-format`. */
  readonly accept: readonly FormatId[];
  readonly params: Params;
  readonly output: OutputOptions;
  /** The page of a multi-page file (TIFF), from 0; other formats have page 0 only. */
  readonly page?: number;
  /**
   * An SVG drawn on the page at the output size: Workers can't decode SVG. It is
   * cloned to the Worker, so the page keeps its copy for the fallback and closes it after.
   */
  readonly bitmap?: ImageBitmap;
}

export interface Processed extends Size {
  readonly blob: Blob;
  /** The upright source size. */
  readonly source: Size;
  readonly input: FormatId;
  readonly format: OutputFormat;
  readonly notes: readonly ImageNote[];
  /** ICO only: the sizes it holds, in px, smallest first. */
  readonly entries?: readonly number[];
  /** Pages in the source file (TIFF); absent for single-image formats. */
  readonly pages?: number;
}

/** A decoded, upright image; `close` frees it. */
export interface Decoded extends Size {
  /** Pages in the file: 1, or more for a multi-page TIFF. */
  readonly pages: number;
  read(area: Rect): Promise<Outcome<Pixels, ProcessCode>>;
  close(): void;
}

/** The canvas side of the pipeline (canvas.ts), faked in unit tests. */
export interface ImageEnv {
  /** One page of `file`, upright, or why not (`damaged` when the browser can't decode it). */
  decode(file: Blob, format: FormatId, page: number): Promise<Outcome<Decoded, ProcessCode>>;
  canEncode(format: CanvasFormat): Promise<boolean>;
  encode(
    pixels: Pixels,
    format: CanvasFormat,
    quality: number,
  ): Promise<Outcome<Blob, ProcessCode>>;
  resize(pixels: Pixels, to: Size, signal: AbortSignal): Promise<Pixels>;
  /** An image the page decoded (SVG), read like any other. */
  wrap(bitmap: ImageBitmap): Decoded;
}

async function readHead(file: Blob): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
  } catch {
    // NotReadableError: the file was moved, changed or deleted after it was picked.
    return null;
  }
}

interface Inspected {
  readonly format: FormatId;
  readonly animated: boolean;
}

async function inspect(
  file: Blob,
  accept: readonly FormatId[],
): Promise<Outcome<Inspected, ProcessCode>> {
  const head = await readHead(file);
  if (!head) return failure("read-failed", "the file could not be read");
  const kind = sniffImage(head);
  if (kind === "heic") return failure("heic-unsupported", "heic");
  if (kind === null || !accept.includes(kind))
    return failure("unsupported-format", kind ?? "other");
  const size = headerSize(kind, head);
  if (size && !withinDecodeLimit(size.width, size.height)) {
    return failure("too-many-pixels", `${size.width} × ${size.height} > ${MAX_DECODE_PIXELS}`);
  }
  return { ok: true, value: { format: kind, animated: isAnimated(kind, head) } };
}

/** The format of `file` by its first bytes, refused when the tool doesn't take it or it is too large. */
export async function checkInput(
  file: Blob,
  accept: readonly FormatId[],
): Promise<Outcome<FormatId, ProcessCode>> {
  const inspected = await inspect(file, accept);
  return inspected.ok ? { ok: true, value: inspected.value.format } : inspected;
}

/** What an encoder hook gives back: the file, its (largest) size, and its notes. */
interface HookEncoded {
  readonly blob: Blob;
  readonly size: Size;
  readonly entries?: readonly number[];
  readonly notes: readonly ImageNote[];
}

/** Writes a format whose row says `encode: "hook"` (ICO) from the full-size pixels. */
export type EncoderHook<Params> = (
  pixels: Pixels,
  params: Params,
  env: ImageEnv,
  signal: AbortSignal,
) => Promise<Outcome<HookEncoded, ProcessCode>>;

export interface EncoderHooks<Params> {
  readonly ico?: EncoderHook<Params>;
}

/** The format written: the requested one, or the input's for "same" (PNG for an input the canvas can't write). */
function targetFormat(input: FormatId, output: OutputOptions): OutputFormat {
  if (output.format !== "same") return output.format;
  return isCanvasFormat(input) ? input : "png";
}

/** Runs one file through the pipeline. Never throws for a bad file: every outcome is a value. */
export async function processImage<Params, Code extends string>(
  job: ProcessJob<Params>,
  env: ImageEnv,
  plan: PlanFn<Params, Code>,
  signal: AbortSignal,
  encoders: EncoderHooks<Params> = {},
): Promise<Outcome<Processed, ProcessCode | Code>> {
  const checked: Outcome<Inspected, ProcessCode> = job.bitmap
    ? job.accept.includes("svg")
      ? { ok: true, value: { format: "svg", animated: false } }
      : failure("unsupported-format", "svg")
    : await inspect(job.file, job.accept);
  if (!checked.ok) return checked;
  const input = checked.value.format;
  let format = targetFormat(input, job.output);
  const hook = format === "ico" ? encoders.ico : undefined;
  if (format === "ico" && !hook) return failure("encode-unavailable", FORMATS.ico.mime);
  // WebP is offered only where detected; "same as input" for a WebP falls back. An ICO
  // holds PNG images.
  const fallback = !(await env.canEncode(format === "ico" ? "png" : format));
  if (fallback && job.output.format !== "same") {
    return failure("encode-unavailable", FORMATS[format].mime);
  }
  if (signal.aborted) return cancelled();

  const opened: Outcome<Decoded, ProcessCode> = job.bitmap
    ? { ok: true, value: env.wrap(job.bitmap) }
    : await env.decode(job.file, input, job.page ?? 0);
  if (!opened.ok) return opened;
  const decoded = opened.value;
  let planned: Plan;
  let pixels: Pixels;
  const source = { width: decoded.width, height: decoded.height };
  try {
    if (!withinDecodeLimit(source.width, source.height)) {
      return failure("too-many-pixels", `${pixelCount(source.width, source.height)} pixels`);
    }
    const result = plan(source, job.params);
    if (!result.ok) return result;
    planned = result.value;
    const read = await decoded.read(planned.crop ?? { x: 0, y: 0, ...source });
    if (!read.ok) return read;
    pixels = read.value;
  } finally {
    decoded.close();
  }
  if (signal.aborted) return cancelled();

  const sameSize = planned.width === pixels.width && planned.height === pixels.height;
  const out = sameSize ? pixels : await env.resize(pixels, planned, signal);
  if (signal.aborted) return cancelled();

  const notes: ImageNote[] = [];
  if (checked.value.animated) notes.push("first-frame");
  if (planned.upscaled) notes.push("upscaled");
  const transparent = hasTransparency(out.data);
  if (fallback) {
    format = transparent ? "png" : "jpeg";
    notes.push("format-changed");
  }
  if (transparent && !FORMATS[format].alpha) {
    flattenOnWhite(out.data);
    notes.push("flattened");
  }
  const pages = decoded.pages > 1 ? { pages: decoded.pages } : {};
  if (hook) {
    const written = await hook(out, job.params, env, signal);
    if (!written.ok) return written;
    if (signal.aborted) return cancelled();
    const { blob, size, entries, notes: more } = written.value;
    return {
      ok: true,
      value: {
        blob,
        ...size,
        source,
        input,
        format: "ico",
        notes: [...notes, ...more],
        ...(entries ? { entries } : {}),
        ...pages,
      },
    };
  }
  const encoded = await env.encode(out, format === "ico" ? "png" : format, job.output.quality);
  if (!encoded.ok) return encoded;
  if (signal.aborted) return cancelled();
  return {
    ok: true,
    value: {
      blob: encoded.value,
      width: out.width,
      height: out.height,
      source,
      input,
      format,
      notes,
      ...pages,
    },
  };
}
