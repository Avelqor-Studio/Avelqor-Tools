// The island's client for worker.ts: starts the Worker on the first file
//, restarts it after large files and failures, and falls back to the page where the
// Worker has no OffscreenCanvas (createImageClient).
import { createImageClient, type ImageClient } from "../../lib/image/client";
import { createWorkerClient } from "../../lib/worker/client";
import type { PlanCode, ResizeSettings } from "./logic";
import { type ResizerOps, resizerPlan } from "./pipeline";

export type ResizerClient = ImageClient<ResizeSettings, PlanCode>;

export function createResizerClient(): ResizerClient {
  return createImageClient(
    createWorkerClient<ResizerOps>(
      () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    ),
    resizerPlan,
  );
}
