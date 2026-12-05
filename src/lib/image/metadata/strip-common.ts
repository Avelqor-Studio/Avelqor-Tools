// Shared parts of the metadata strippers (JPEG, PNG and WebP): the refusal
// mechanism, output assembly, the removed-bytes summary and the EXIF Orientation decision.
import { isComplete, type Warning } from "./common";
import { readTiff } from "./tiff";

export interface RemovedSummary<Kind extends string> {
  readonly kind: Kind;
  /** Segments or chunks removed or trimmed (a trailer counts as one). */
  readonly segments: number;
  /** Bytes removed, including markers, chunk headers, CRCs and padding. */
  readonly bytes: number;
}

export interface OrientationOutcome {
  /** Orientation as stored in the EXIF block that decides it; null when there is none. */
  readonly input: number | null;
  /** Value in the output's minimal EXIF (2–8); null when none is written. */
  readonly written: number | null;
  /**
   * `exif`: a valid value (1–8). `invalid`: 0, 9+, not one SHORT, or (WebP) a repeated tag,
   * which browsers ignore. `unreadable`: the EXIF block could not be read. `none`: no EXIF or
   * no Orientation tag.
   */
  readonly source: "exif" | "invalid" | "unreadable" | "none";
}

export interface StripFailure<Code extends string> {
  readonly ok: false;
  readonly code: Code | "internal-error";
  readonly offset: number | null;
  readonly detail: string;
}

/** Thrown inside a stripper; `runStrip` turns it into a failure result. */
export class Refusal<Code extends string> extends Error {
  constructor(
    readonly code: Code,
    readonly offset: number | null,
    detail: string,
  ) {
    super(detail);
  }
}

/** Runs `strip`, turning a Refusal or any other exception into a failure. Never throws. */
export function runStrip<Success, Code extends string>(
  strip: () => Success,
): Success | StripFailure<Code> {
  try {
    return strip();
  } catch (error) {
    if (error instanceof Refusal) {
      // Every Refusal thrown under `strip` carries one of the caller's codes.
      return { ok: false, code: error.code as Code, offset: error.offset, detail: error.message };
    }
    // Defence in depth: the fuzz tests assert this never happens.
    return { ok: false, code: "internal-error", offset: null, detail: String(error) };
  }
}

/** A range of the input or new bytes. */
export type Piece = { readonly start: number; readonly end: number } | Uint8Array;

/** Appends the range [start, end), merging it with a directly preceding range. */
export function pushRange(pieces: Piece[], start: number, end: number): void {
  const last = pieces.at(-1);
  if (last && !(last instanceof Uint8Array) && last.end === start) {
    pieces[pieces.length - 1] = { start: last.start, end };
  } else {
    pieces.push({ start, end });
  }
}

export function pieceLength(piece: Piece): number {
  return piece instanceof Uint8Array ? piece.length : piece.end - piece.start;
}

/** Copies the pieces into one new buffer (the only copy of the image data). */
export function assemble(bytes: Uint8Array, pieces: readonly Piece[]): Uint8Array {
  let total = 0;
  for (const piece of pieces) total += pieceLength(piece);
  const out = new Uint8Array(total);
  let p = 0;
  for (const piece of pieces) {
    const part = piece instanceof Uint8Array ? piece : bytes.subarray(piece.start, piece.end);
    out.set(part, p);
    p += part.length;
  }
  return out;
}

/** Counts removed parts per kind and reports them in a fixed order. */
export class RemovedTally<Kind extends string> {
  readonly #counts = new Map<Kind, { segments: number; bytes: number }>();

  add(kind: Kind, bytes: number): void {
    const entry = this.#counts.get(kind) ?? { segments: 0, bytes: 0 };
    entry.segments++;
    entry.bytes += bytes;
    this.#counts.set(kind, entry);
  }

  summary(order: readonly Kind[]): { removed: RemovedSummary<Kind>[]; removedBytes: number } {
    const removed = order.flatMap((kind) => {
      const entry = this.#counts.get(kind);
      return entry ? [{ kind, segments: entry.segments, bytes: entry.bytes }] : [];
    });
    return { removed, removedBytes: removed.reduce((sum, entry) => sum + entry.bytes, 0) };
  }
}

/** Where an EXIF block's TIFF data sits in the input. */
export interface ExifBlock {
  /** Offset of the segment or chunk, for error results. */
  readonly offset: number;
  readonly tiffStart: number;
  readonly tiffLength: number;
}

interface ExifOrientation {
  readonly offset: number;
  /** Raw value read by readTiff, whatever its type. */
  readonly raw: number | null;
  /** The value browsers apply: one SHORT with count 1. */
  readonly applied: number | null;
  readonly repeated: boolean;
  readonly unreadable: boolean;
}

/** True for the Orientation values that need a minimal EXIF in the output: 2–8. */
const rotates = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 2 && value <= 8;

export function exifOrientation(bytes: Uint8Array, block: ExifBlock): ExifOrientation {
  const warnings: Warning[] = [];
  const info = readTiff(bytes, block.tiffStart, block.tiffLength, warnings);
  const entry = info.orientationEntry;
  const applied = entry && entry.type === 3 && entry.count === 1 ? info.orientation : null;
  return {
    offset: block.offset,
    raw: info.orientation,
    applied,
    repeated: entry?.repeated ?? false,
    unreadable: applied === null && !isComplete(warnings),
  };
}

/** The outcome for one block's Orientation, written when it is one SHORT 2–8. */
export function orientationOutcome(info: ExifOrientation): OrientationOutcome {
  const { raw, applied, unreadable } = info;
  if (applied !== null && applied >= 1 && applied <= 8) {
    return { input: applied, written: rotates(applied) ? applied : null, source: "exif" };
  }
  if (applied !== null || raw !== null) return { input: raw, written: null, source: "invalid" };
  return { input: null, written: null, source: unreadable ? "unreadable" : "none" };
}

/**
 * The Orientation the input displays with, for containers whose engines apply EXIF (JPEG APP1
 * before the first SOS, PNG eXIf before the first IDAT), given the blocks in file order. The
 * engines that apply it all use the first block's value when it is one SHORT. When the first
 * block has none, some engines go on to a later block and some do not, and they read a
 * repeated tag differently: those inputs are refused.
 */
export function decideOrientation(
  bytes: Uint8Array,
  blocks: readonly ExifBlock[],
): OrientationOutcome {
  const first = blocks[0];
  if (!first) return { input: null, written: null, source: "none" };
  const firstInfo = exifOrientation(bytes, first);
  for (const [i, block] of blocks.entries()) {
    const info = i === 0 ? firstInfo : exifOrientation(bytes, block);
    if (info.repeated) {
      throw new Refusal("orientation-conflict", info.offset, "Orientation tag repeated in IFD0");
    }
    if (info.applied === null) continue;
    if (i > 0 && rotates(info.applied)) {
      throw new Refusal(
        "orientation-conflict",
        info.offset,
        "the first EXIF block has no usable Orientation but a later one has",
      );
    }
    break;
  }
  return orientationOutcome(firstInfo);
}
