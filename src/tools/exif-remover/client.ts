// The island's client for worker.ts. The Worker starts on the first file, not on
// page load; a crashed one is replaced on the next run.
import { createWorkerClient, type WorkerClient } from "../../lib/worker/client";
import type { ExifOps } from "./pipeline";

export function createExifClient(): WorkerClient<ExifOps> {
  return createWorkerClient<ExifOps>(
    () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
  );
}
