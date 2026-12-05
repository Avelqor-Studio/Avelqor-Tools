// What the EXIF remover's Worker does with a file's bytes: scan
// for the "found" summary, or clean and verify. Pure and synchronous except `readInput`, so unit
// tests run it without a Worker; worker.ts adds the Blob.
import { MAX_INPUT_BYTES } from "../../lib/image/metadata/common";
import { type ImageFormat, readMetadata, sniffFormat } from "../../lib/image/metadata/read";
import { isHeic, type StripCode, stripMetadata } from "../../lib/image/metadata/strip";
import { type Residue, verifyClean } from "../../lib/image/metadata/verify";
import { type Failure, failure, type Outcome } from "../../lib/worker/protocol";
import { type Findings, summarize } from "./findings";

export type ScanCode = "heic" | "unsupported-format" | "too-large" | "read-failed";
/** Refusals the first bytes and the size decide, before the whole file is read. */
type EarlyCode = "heic" | "unsupported-format" | "too-large";
export type CleanCode = StripCode | "verification-failed" | "read-failed";

export interface CleanValue {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly type: string;
  readonly removedBytes: number;
  /** The cleaned file's own summary: what was kept (colour profile, Orientation). */
  readonly after: Findings;
}

/** The result posted to the main thread: CleanValue with the bytes as a Blob. */
export interface CleanedFile {
  readonly blob: Blob;
  readonly removedBytes: number;
  readonly after: Findings;
}

/** The Worker's operations. */
export interface ExifOps {
  readonly scan: {
    readonly input: { readonly file: File };
    readonly output: Findings;
    readonly code: ScanCode;
  };
  readonly clean: {
    readonly input: { readonly file: File };
    readonly output: CleanedFile;
    readonly code: CleanCode;
  };
}

const MIME: Readonly<Record<ImageFormat, string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Residue kinds joined, for the `verification-failed` detail the UI turns into text. */
const residueDetail = (residue: readonly Residue[]): string => residue.join(",");

/**
 * Bytes read before the whole file: enough for every signature and for an HEIF `ftyp`
 * box with `isHeic`'s 64 brands (272 bytes). An `ftyp` box longer than this makes `isHeic` false,
 * so such a file is refused as `unsupported-format` instead of `heic`: a refusal either way.
 */
export const HEAD_BYTES = 4096;

/** The refusal a file's size or first bytes already decide; null when the whole file is needed. */
function refuseEarly(head: Uint8Array, size: number): Failure<EarlyCode> | null {
  if (size > MAX_INPUT_BYTES) return failure("too-large", `larger than ${MAX_INPUT_BYTES} bytes`);
  if (sniffFormat(head) !== null) return null;
  return isHeic(head)
    ? failure("heic", "HEIF/HEIC file")
    : failure("unsupported-format", "not JPEG, PNG or WebP");
}

async function readBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    // NotReadableError: the file was moved, changed or deleted after it was picked.
    return null;
  }
}

/**
 * Reads the first HEAD_BYTES, refuses HEIC and other formats from them, and reads the whole file
 * only for a JPEG, PNG or WebP: a refused 100 MB file costs 4 KB of memory, not 100 MB.
 */
export async function readInput(
  file: Blob,
): Promise<Outcome<Uint8Array<ArrayBuffer>, EarlyCode | "read-failed">> {
  const readFailed = () => failure<"read-failed">("read-failed", "the file could not be read");
  const head = await readBytes(file.slice(0, HEAD_BYTES));
  if (!head) return readFailed();
  const refused = refuseEarly(head, file.size);
  if (refused) return refused;
  const bytes = file.size <= HEAD_BYTES ? head : await readBytes(file);
  return bytes ? { ok: true, value: bytes } : readFailed();
}

export function scanBytes(bytes: Uint8Array): Outcome<Findings, ScanCode> {
  if (bytes.byteLength > MAX_INPUT_BYTES) {
    return failure("too-large", `larger than ${MAX_INPUT_BYTES} bytes`);
  }
  if (sniffFormat(bytes) === null) {
    return isHeic(bytes)
      ? failure("heic", "HEIF/HEIC file")
      : failure("unsupported-format", "not JPEG, PNG or WebP");
  }
  const findings = summarize(readMetadata(bytes));
  return findings
    ? { ok: true, value: findings }
    : failure("unsupported-format", "not JPEG, PNG or WebP");
}

function toPlain(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? (bytes as Uint8Array<ArrayBuffer>)
    : new Uint8Array(bytes);
}

/** Strips, parses the output again and accepts it only when verifyClean does. */
export function cleanBytes(
  bytes: Uint8Array,
  strip = stripMetadata,
): Outcome<CleanValue, CleanCode> {
  const result = strip(bytes);
  if (!result.ok) return failure(result.code, result.detail);
  // The strippers allocate a plain ArrayBuffer; copy only if one ever does not (Blob parts need it).
  const out = toPlain(result.bytes);
  const report = readMetadata(out);
  const verification = verifyClean(report);
  const after = summarize(report);
  if (!verification.ok || after === null || report.format === null) {
    return failure(
      "verification-failed",
      verification.ok ? "incomplete" : residueDetail(verification.residue),
    );
  }
  return {
    ok: true,
    value: { bytes: out, type: MIME[report.format], removedBytes: result.removedBytes, after },
  };
}
