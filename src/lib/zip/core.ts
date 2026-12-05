// Builds a ZIP with fflate's synchronous streaming classes. Runs in the ZIP Worker
// (worker.ts); pure enough to unit test in Node. fflate's async API is not used: it starts its
// own Workers from blob: URLs, which `worker-src 'self'` blocks.
import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { outputNames } from "../files/names";
import { cancelled, failure, type Outcome } from "../worker/protocol";
import { checkLimits, type ZipCode, type ZipFile } from "./limits";

// Already compressed formats are stored: deflate costs CPU on a phone for a gain that depends on
// the file (measured on our synthetic fixtures), and storing keeps ZIP time and
// memory predictable.
const STORED = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif", "zip"]);
const DEFLATE_LEVEL = 6;
/** Output is folded into a Blob part every 8 MiB, so the browser can move it off the JS heap. */
const PART_BYTES = 8 * 1024 * 1024;

export function compressionFor(name: string): "store" | "deflate" {
  const dot = name.lastIndexOf(".");
  return dot > 0 && STORED.has(name.slice(dot + 1).toLowerCase()) ? "store" : "deflate";
}

export interface BuildOptions {
  readonly signal?: AbortSignal | undefined;
  readonly progress?: ((done: number, total: number) => void) | undefined;
  /** Modification time of every entry. Default now; never the input files' own dates. */
  readonly date?: Date | undefined;
}

/**
 * A flat ZIP of `files` in order, names made safe and unique by `outputNames`. Entries get the
 * ZIP's creation time, not the files' `lastModified`, which is metadata from the user's device.
 */
export async function buildZip(
  files: readonly ZipFile[],
  options: BuildOptions = {},
): Promise<Outcome<Blob, ZipCode>> {
  const limit = checkLimits(files.map((file) => file.data.size));
  if (limit) return limit;
  const { signal, progress } = options;
  const date = options.date ?? new Date();
  const names = outputNames(files.map((file) => file.name));

  const parts: Blob[] = [];
  let chunks: Uint8Array<ArrayBuffer>[] = [];
  let buffered = 0;
  let error: Error | null = null;
  const flush = () => {
    if (chunks.length === 0) return;
    parts.push(new Blob(chunks));
    chunks = [];
    buffered = 0;
  };
  const zip = new Zip((err, data) => {
    if (err) {
      error = err;
      return;
    }
    chunks.push(data as Uint8Array<ArrayBuffer>);
    buffered += data.length;
    if (buffered >= PART_BYTES) flush();
  });

  for (const [index, file] of files.entries()) {
    if (signal?.aborted) return cancelled();
    const name = names[index] as string;
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.data.arrayBuffer());
    } catch (reason) {
      return failure("read-failed", `${name}: ${String(reason)}`);
    }
    if (signal?.aborted) return cancelled();
    const entry =
      compressionFor(name) === "store"
        ? new ZipPassThrough(name)
        : new ZipDeflate(name, { level: DEFLATE_LEVEL });
    entry.mtime = date;
    zip.add(entry);
    entry.push(bytes, true);
    if (error) throw error;
    progress?.(index + 1, files.length);
  }
  zip.end();
  if (error) throw error;
  flush();
  return { ok: true, value: new Blob(parts, { type: "application/zip" }) };
}
