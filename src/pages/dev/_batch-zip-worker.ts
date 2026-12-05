// Demo Worker for /dev/batch-zip/: returns each JPEG, PNG or WebP unchanged and refuses
// anything else, optionally after a cancellable delay, so the e2e can exercise the protocol, the
// batch runner and the ZIP with real Workers. Dev only, never built.
import { sniffFormat } from "../../lib/image/metadata/read";
import { cancelled, failure, serve } from "../../lib/worker/protocol";

export interface DemoOps {
  readonly copy: {
    readonly input: { readonly file: File; readonly delayMs: number };
    readonly output: Blob;
    readonly code: "not-an-image";
  };
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

serve<DemoOps>({
  copy: async ({ file, delayMs }, { signal }) => {
    if (delayMs > 0) await wait(delayMs, signal);
    if (signal.aborted) return { outcome: cancelled() };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (sniffFormat(bytes) === null)
      return { outcome: failure("not-an-image", "Not a JPEG, PNG or WebP file.") };
    return { outcome: { ok: true, value: new Blob([bytes], { type: file.type }) } };
  },
});
