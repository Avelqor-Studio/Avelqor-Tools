// The HEIC to JPG Worker. libheif's glue and WASM are separate files, loaded
// on the first file only, never in the page's JS: the glue by import(), the .wasm by
// fetch, compiled here, so only this Worker's own CSP needs 'wasm-unsafe-eval' (public/_headers).
// Decoding, colour conversion and encoding all run here; the page gets a Blob.
import wasmUrl from "libheif-js/libheif-wasm/libheif.wasm?url";
import { cancelled, failure, type Outcome, serve } from "../../lib/worker/protocol";
import type { Libheif } from "./decode";
import {
  type ConvertCode,
  type Converted,
  type HeicOps,
  normalizeOptions,
  OUTPUT,
  readInput,
} from "./logic";
import { toPixels } from "./pipeline";

let loading: Promise<Libheif> | null = null;

function loadLibheif(): Promise<Libheif> {
  if (!loading) {
    const started = (async () => {
      const [glue, response] = await Promise.all([
        import("libheif-js/libheif-wasm/libheif.js"),
        fetch(wasmUrl),
      ]);
      if (!response.ok) throw new Error(`libheif.wasm: HTTP ${response.status}`);
      const wasmBinary = new Uint8Array(await response.arrayBuffer());
      return glue.default({ wasmBinary }) as unknown as Libheif;
    })();
    // A failed load (offline) is retried on the next file.
    started.catch(() => {
      loading = null;
    });
    loading = started;
  }
  return loading;
}

/**
 * A 2D OffscreenCanvas of the image's size, or why there is none. Feature test, not a browser
 * check: a canvas past the browser's area or memory limit may be created yet draw
 * nothing, so one pixel in its far corner is drawn and read back.
 */
function canvasFor(
  width: number,
  height: number,
): OffscreenCanvasRenderingContext2D | "canvas-unavailable" | "too-large-for-browser" {
  if (typeof OffscreenCanvas === "undefined") return "canvas-unavailable";
  try {
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (!context) return "too-large-for-browser";
    context.fillStyle = "#000";
    context.fillRect(width - 1, height - 1, 1, 1);
    return context.getImageData(width - 1, height - 1, 1, 1).data[3] === 255
      ? context
      : "too-large-for-browser";
  } catch {
    return "too-large-for-browser";
  }
}

// Emscripten aborts with a RuntimeError ("Aborted(OOM)") when the WASM heap can't grow.
const isWasmOutOfMemory = (error: unknown) =>
  error instanceof WebAssembly.RuntimeError && /OOM|memory/i.test(error.message);

serve<HeicOps>({
  convert: async ({ file, options: requested }, { signal }) => {
    const options = normalizeOptions(requested);
    const input = await readInput(file);
    if (!input.ok) return { outcome: input };
    if (signal.aborted) return { outcome: cancelled() };
    let lib: Libheif;
    try {
      lib = await loadLibheif();
    } catch (error) {
      return { outcome: failure("decoder-unavailable", String(error)) };
    }
    if (signal.aborted) return { outcome: cancelled() };

    // Set by the canvas test inside toPixels; a holder so TypeScript sees the assignment.
    const target: { context: OffscreenCanvasRenderingContext2D | null } = { context: null };
    let pixels: ReturnType<typeof toPixels>;
    try {
      pixels = toPixels(lib, input.value, {
        format: options.format,
        checkCanvas: (width, height) => {
          const result = canvasFor(width, height);
          if (typeof result === "string") return result;
          target.context = result;
          return null;
        },
      });
    } catch (error) {
      if (isWasmOutOfMemory(error)) return { outcome: failure("out-of-memory", String(error)) };
      throw error;
    }
    if (!pixels.ok) return { outcome: pixels };
    const { context } = target;
    if (!context) return { outcome: failure("internal-error", "canvas test did not run") };
    if (signal.aborted) return { outcome: cancelled() };

    const { rgba, width, height, notes } = pixels.value;
    const { canvas } = context;
    let outcome: Outcome<Converted, ConvertCode>;
    try {
      context.putImageData(new ImageData(rgba, width, height), 0, 0);
      const blob = await canvas.convertToBlob({
        type: OUTPUT[options.format].type,
        quality: options.quality,
      });
      outcome = { ok: true, value: { blob, width, height, notes } };
    } catch (error) {
      outcome = failure("encode-failed", String(error));
    } finally {
      // Gives the canvas memory back before the next file.
      canvas.width = 1;
      canvas.height = 1;
    }
    return { outcome: signal.aborted ? cancelled() : outcome };
  },
});
