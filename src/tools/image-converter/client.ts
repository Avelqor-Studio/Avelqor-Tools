// The island's clients: each starts its Worker on the first file
//, restarts it after large files and failures, and falls back to the page where the
// Worker has no OffscreenCanvas (createImageClient). `plain` runs worker.ts (no pica); `ico` runs
// ico-worker.ts, the only converter Worker with pica, for ICO output.
import { createImageClient, type ImageClient } from "../../lib/image/client";
import { createWorkerClient } from "../../lib/worker/client";
import { type ConvertCode, type ConverterOps, type ConvertParams, keepSize } from "./pipeline";

export type ConverterClient = ImageClient<ConvertParams, ConvertCode>;

export function createConverterClient(kind: "plain" | "ico" = "plain"): ConverterClient {
  if (kind === "ico") {
    return createImageClient(
      createWorkerClient<ConverterOps>(
        () => new Worker(new URL("./ico-worker.ts", import.meta.url), { type: "module" }),
      ),
      keepSize,
      undefined,
      // Only for the page fallback, so the packer loads only there.
      {
        ico: async (...args) => (await import("../../lib/image/ico")).encodeIco(...args),
      },
    );
  }
  return createImageClient(
    createWorkerClient<ConverterOps>(
      () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    ),
    keepSize,
  );
}
