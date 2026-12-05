// The island's client for heic-worker.ts. The Worker starts on the first
// file, not on page load. It is restarted after any file over WORKER_RESTART_PIXELS and
// after any failure past the input check, because WASM memory never shrinks and an aborted WASM
// module can't be reused; recompiling takes about 18 ms. Run one file at a time.
import { WORKER_RESTART_PIXELS } from "../../lib/image/limits";
import { createWorkerClient, type WorkerClient } from "../../lib/worker/client";
import type { OpOutcome } from "../../lib/worker/protocol";
import type { ConvertOptions, HeicOps } from "./logic";

type ConvertOutcome = OpOutcome<HeicOps, "convert">;

export interface HeicClient {
  convert(file: File, options: ConvertOptions, signal?: AbortSignal): Promise<ConvertOutcome>;
  terminate(): void;
}

/** Failures decided before the decoder ran: the Worker's memory is untouched. */
const BEFORE_DECODER = new Set<string>(["not-heic", "read-failed", "worker-unavailable"]);

/** True when the Worker should be replaced after this outcome. */
export function needsRestart(outcome: ConvertOutcome): boolean {
  if (outcome.ok) return outcome.value.width * outcome.value.height > WORKER_RESTART_PIXELS;
  return !BEFORE_DECODER.has(outcome.code);
}

/** Wraps a Worker client with the restart rule; the factory is a test seam. */
export function withRestarts(client: WorkerClient<HeicOps>): HeicClient {
  return {
    async convert(file, options, signal) {
      const outcome = await client.run("convert", { file, options }, { signal });
      if (needsRestart(outcome)) client.terminate();
      return outcome;
    },
    terminate: () => client.terminate(),
  };
}

export function createHeicClient(): HeicClient {
  return withRestarts(
    createWorkerClient<HeicOps>(
      () => new Worker(new URL("./heic-worker.ts", import.meta.url), { type: "module" }),
    ),
  );
}
