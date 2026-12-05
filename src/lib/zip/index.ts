// ZIP download for batches. The ZIP is built in its own
// Worker, started per ZIP and stopped after it, so fflate never loads on page load
// and its memory is released when the ZIP is done.
import { createWorkerClient } from "../worker/client";
import type { Outcome } from "../worker/protocol";
import { checkLimits, type ZipCode, type ZipFile, type ZipOps } from "./limits";

export { ZIP_MAX_BYTES, type ZipCode, type ZipFile } from "./limits";

export interface ZipOptions {
  readonly signal?: AbortSignal | undefined;
  /** Files added so far, for a "Preparing ZIP: 3 of 10" status. */
  readonly onProgress?: ((done: number, total: number) => void) | undefined;
}

/**
 * A ZIP of `files` (flat, names made safe and unique). Images are stored, text is deflated.
 * Over ZIP_MAX_BYTES of input it fails with `zip-too-large` without starting the Worker.
 */
export async function createZip(
  files: readonly ZipFile[],
  options: ZipOptions = {},
): Promise<Outcome<Blob, ZipCode>> {
  const limit = checkLimits(files.map((file) => file.data.size));
  if (limit) return limit;
  const client = createWorkerClient<ZipOps>(
    () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
  );
  try {
    return await client.run("zip", { files }, options);
  } finally {
    client.terminate();
  }
}
