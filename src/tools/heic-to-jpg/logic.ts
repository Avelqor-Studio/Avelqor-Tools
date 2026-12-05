// HEIC to JPG: options, outcome codes and the input check. Pure; the Worker (heic-worker.ts) decodes and encodes.
import { sniffFormat } from "../../lib/image/metadata/read";
import { isHeic } from "../../lib/image/metadata/strip";
import { failure, type Outcome } from "../../lib/worker/protocol";

export type OutputFormat = "jpeg" | "png";

export interface ConvertOptions {
  readonly format: OutputFormat;
  /** JPG quality, 0.5–1.0. Ignored for PNG. */
  readonly quality: number;
}

/** JPG quality bounds; the island's slider uses them. */
export const QUALITY_MIN = 0.5;
export const QUALITY_MAX = 1;
export const DEFAULT_OPTIONS: ConvertOptions = { format: "jpeg", quality: 0.92 };

/** MIME type and file extension of each output format. */
export const OUTPUT: Readonly<Record<OutputFormat, { type: string; extension: string }>> = {
  jpeg: { type: "image/jpeg", extension: "jpg" },
  png: { type: "image/png", extension: "png" },
};

/** Options from any input: unknown format → JPG; quality clamped to 0.5–1.0, two decimals. */
export function normalizeOptions(input: {
  readonly format?: unknown;
  readonly quality?: unknown;
}): ConvertOptions {
  const format: OutputFormat = input.format === "png" ? "png" : "jpeg";
  const raw = typeof input.quality === "number" ? input.quality : Number.NaN;
  const quality = Number.isFinite(raw)
    ? Math.round(Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, raw)) * 100) / 100
    : DEFAULT_OPTIONS.quality;
  return { format, quality };
}

export type ConvertCode =
  /**
   * Not HEIF/HEVC by its first bytes (JPEG, PNG, AVIF, a damaged `ftyp`…). The
   * failure's detail is the file's InputKind, so the island can name the format.
   */
  | "not-heic"
  /** The file could not be read (moved or deleted after it was picked). */
  | "read-failed"
  /** HEIC by signature, but libheif can't parse or decode it (truncated, corrupt). */
  | "damaged"
  /** Above MAX_DECODE_PIXELS. */
  | "too-many-pixels"
  /** No OffscreenCanvas in this browser's Workers. */
  | "canvas-unavailable"
  /** This browser could not allocate a canvas of the image's size. */
  | "too-large-for-browser"
  /** The decoder files could not be loaded (offline after the page loaded). */
  | "decoder-unavailable"
  | "encode-failed";

/** Per-file notes the island shows next to a converted file. */
export type HeicNote =
  /** A burst or collection: only the primary image was converted. */
  | { readonly kind: "multi-image"; readonly images: number }
  /** HDR (PQ/HLG) without tone mapping, or a colour space we don't convert. */
  | { readonly kind: "may-look-different"; readonly reason: "hdr" | "colour-space" };

export interface Converted {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly notes: readonly HeicNote[];
}

/** The Worker's operations. */
export interface HeicOps {
  readonly convert: {
    readonly input: { readonly file: File; readonly options: ConvertOptions };
    readonly output: Converted;
    readonly code: ConvertCode;
  };
}

/**
 * Bytes read before the whole file: an `ftyp` box with `isHeic`'s 64 brands fits (as in the
 * EXIF remover). A file that isn't HEIC is refused from these bytes alone.
 */
export const HEAD_BYTES = 4096;

async function readBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    // NotReadableError: the file was moved, changed or deleted after it was picked.
    return null;
  }
}

/** What a file is by its first bytes: HEIC, one of the formats the resizer takes, or other. */
export type InputKind = "heic" | "jpeg" | "png" | "webp" | "other";

export function inputKind(head: Uint8Array): InputKind {
  if (isHeic(head)) return "heic";
  return sniffFormat(head) ?? "other";
}

/** The kind of `file` from its first HEAD_BYTES, or null when it can't be read. */
export async function headKind(file: Blob): Promise<InputKind | null> {
  const head = await readBytes(file.slice(0, HEAD_BYTES));
  return head ? inputKind(head) : null;
}

/** The InputKind carried in a `not-heic` failure's detail; anything unknown is "other". */
export function notHeicKind(detail: string): Exclude<InputKind, "heic"> {
  return detail === "jpeg" || detail === "png" || detail === "webp" ? detail : "other";
}

/** Checks the signature from the first bytes (never the name), then reads the whole file. */
export async function readInput(
  file: Blob,
): Promise<Outcome<Uint8Array<ArrayBuffer>, "not-heic" | "read-failed">> {
  const kind = await headKind(file);
  if (kind === null) return failure("read-failed", "the file could not be read");
  if (kind !== "heic") return failure("not-heic", kind);
  const bytes = await readBytes(file);
  return bytes ? { ok: true, value: bytes } : failure("read-failed", "the file could not be read");
}
