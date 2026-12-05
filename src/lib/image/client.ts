// Main-thread client of an image Worker (serve.ts). The Worker starts on the
// first file, never on page load. It is restarted after a file above
// WORKER_RESTART_PIXELS and after any failure past the input check, because WASM memory (pica)
// grows but never shrinks. When the Worker reports `canvas-unavailable`, this and every later
// file run through the page fallback (page-env.ts, loaded then), which still resizes and decodes
// hook formats (TIFF) in the Worker. Run one file at a time.
import type { WorkerClient } from "../worker/client";
import { cancelled, type OpOutcome, toFailure } from "../worker/protocol";
import type { HookDecoder } from "./canvas";
import { WORKER_RESTART_PIXELS } from "./limits";
import type { EncoderHooks, ImageEnv, PlanFn, ProcessJob } from "./pipeline";
import type { ImageOps, Resizer } from "./serve";

type Ops<P, C extends string> = ImageOps<P, C>;
export type ProcessOutcome<P, C extends string> = OpOutcome<Ops<P, C>, "process">;

export interface ImageClient<P, C extends string> {
  /** Never rejects: every failure is an outcome. */
  process(job: ProcessJob<P>, signal?: AbortSignal): Promise<ProcessOutcome<P, C>>;
  terminate(): void;
}

/** Failures decided before any pixel was decoded: the Worker's memory is untouched. */
const BEFORE_DECODE = new Set<string>([
  "unsupported-format",
  "heic-unsupported",
  "read-failed",
  "too-many-pixels",
  "canvas-unavailable",
  "worker-unavailable",
]);

/** True when the Worker should be replaced after this outcome. */
export function needsRestart(outcome: ProcessOutcome<unknown, string>): boolean {
  if (outcome.ok) {
    const { source, width, height } = outcome.value;
    return Math.max(source.width * source.height, width * height) > WORKER_RESTART_PIXELS;
  }
  return !BEFORE_DECODE.has(outcome.code);
}

/** The page fallback's pieces, loaded on first use; a test seam. */
export type LoadFallback = () => Promise<{
  readonly pageEnv: (resize: Resizer, decode: HookDecoder) => ImageEnv;
  readonly processImage: typeof import("./pipeline").processImage;
}>;

const loadFallback: LoadFallback = async () => {
  const [{ pageEnv }, { processImage }] = await Promise.all([
    import("./page-env"),
    import("./pipeline"),
  ]);
  return { pageEnv, processImage };
};

/** Wraps a Worker client with the restart rule and the page fallback. */
export function createImageClient<P, C extends string>(
  worker: WorkerClient<Ops<P, C>>,
  plan: PlanFn<P, C>,
  load: LoadFallback = loadFallback,
  /** The Worker's encoder hooks, run on the page in the fallback (their resizes stay in the Worker). */
  encoders: EncoderHooks<P> = {},
): ImageClient<P, C> {
  let onPage = false;

  const resizeInWorker: Resizer = async (pixels, to, signal) => {
    const outcome = await worker.run(
      "resize",
      { pixels, to },
      { signal, transfer: [pixels.data.buffer] },
    );
    if (!outcome.ok) throw new Error(outcome.detail);
    return outcome.value;
  };

  const decodeInWorker: HookDecoder = (file, format, page) =>
    worker.run("decode", { file, format, page });

  async function viaPage(job: ProcessJob<P>, signal: AbortSignal): Promise<ProcessOutcome<P, C>> {
    try {
      const { pageEnv, processImage } = await load();
      return await processImage(
        job,
        pageEnv(resizeInWorker, decodeInWorker),
        plan,
        signal,
        encoders,
      );
    } catch (error) {
      return signal.aborted ? cancelled() : toFailure(error);
    }
  }

  return {
    async process(job, signal = new AbortController().signal) {
      if (!onPage) {
        const outcome = await worker.run("process", job, { signal });
        if (outcome.ok || outcome.code !== "canvas-unavailable") {
          if (needsRestart(outcome)) worker.terminate();
          return outcome;
        }
        onPage = true;
      }
      const outcome = await viaPage(job, signal);
      if (needsRestart(outcome)) worker.terminate();
      return outcome;
    },
    terminate: () => worker.terminate(),
  };
}
