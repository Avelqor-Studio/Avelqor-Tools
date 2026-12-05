// ZIP limits and types shared by the main thread (index.ts) and the ZIP Worker (core.ts). No
// fflate import here, so the main thread can check limits without loading it.
import { type Failure, failure } from "../worker/protocol";

/**
 * Most input bytes in one ZIP: 512 MiB. A conservative guess, to revisit with real-device data:
 * iOS Safari's memory limit is unverified and the ZIP is built in memory next to the files it
 * holds. Above it a tool offers the files one by one instead.
 */
export const ZIP_MAX_BYTES = 512 * 1024 * 1024;
/** ZIP32 entry limit; fflate writes no ZIP64. */
export const ZIP_MAX_ENTRIES = 65_535;

export type ZipCode = "zip-empty" | "zip-too-large" | "zip-too-many-files" | "read-failed";

export interface ZipFile {
  /** Made safe and unique again inside the ZIP (outputNames), so a caller's slip can't escape. */
  readonly name: string;
  readonly data: Blob;
}

export interface ZipOps {
  readonly zip: {
    readonly input: { readonly files: readonly ZipFile[] };
    readonly output: Blob;
    readonly code: ZipCode;
  };
}

/** The failure for a ZIP of files with these sizes, or null when it is within the limits. */
export function checkLimits(sizes: readonly number[]): Failure<ZipCode> | null {
  if (sizes.length === 0) return failure("zip-empty", "No files to put in the ZIP.");
  if (sizes.length > ZIP_MAX_ENTRIES)
    return failure("zip-too-many-files", `${sizes.length} files; at most ${ZIP_MAX_ENTRIES}.`);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total > ZIP_MAX_BYTES)
    return failure("zip-too-large", `${total} bytes; at most ${ZIP_MAX_BYTES}.`);
  return null;
}
