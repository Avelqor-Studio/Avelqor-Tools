// The Worker side of the shared image pipeline. A tool's worker.ts calls
// `serveImage` with its plan and, when it resizes, a resizer (pica.ts): a tool that never resizes
// leaves pica out of its Worker. Two operations:
// - `process`: the whole pipeline here, with OffscreenCanvas;
// - `resize`: RGBA in, RGBA out, for the page fallback where this Worker has no OffscreenCanvas;
// - `decode`: one page of a format with a decoder hook (TIFF) to RGBA, for the same fallback, so
//   the decoder never loads on the page.
// Decoder hooks are loaded on the first file of their format.
import { failure, type OpMap, type Outcome, serve } from "../worker/protocol";
import { type CanvasKit, canvasEnv, type HookDecoded, type HookDecoder } from "./canvas";
import type { FormatId } from "./formats";
import {
  type EncoderHooks,
  type PlanFn,
  type ProcessCode,
  type Processed,
  type ProcessJob,
  processImage,
} from "./pipeline";
import type { Pixels, Size } from "./pixels";

export type Resizer = (pixels: Pixels, to: Size, signal: AbortSignal) => Promise<Pixels>;

/** The operations of an image Worker whose plan takes `Params` and fails with `Code`. */
export interface ImageOps<Params, Code extends string> {
  readonly process: {
    readonly input: ProcessJob<Params>;
    readonly output: Processed;
    readonly code: ProcessCode | Code;
  };
  readonly resize: {
    readonly input: { readonly pixels: Pixels; readonly to: Size };
    readonly output: Pixels;
    readonly code: never;
  };
  readonly decode: {
    readonly input: { readonly file: Blob; readonly format: FormatId; readonly page: number };
    readonly output: HookDecoded;
    readonly code: ProcessCode;
  };
}

/** One format's decoder: a page of the file as upright pixels. */
type FormatDecoder = (file: Blob, page: number) => Promise<Outcome<HookDecoded, ProcessCode>>;

/** Decoder modules by format, each loaded with import() on its first file. */
export type DecoderLoaders = Readonly<Partial<Record<FormatId, () => Promise<FormatDecoder>>>>;

/** One HookDecoder over the loaders, loading each module once. */
export function hookDecoder(loaders: DecoderLoaders): HookDecoder {
  const loaded = new Map<FormatId, Promise<FormatDecoder>>();
  return async (file, format, page) => {
    const load = loaders[format];
    if (!load) return failure("unsupported-format", format);
    let decoder = loaded.get(format);
    if (!decoder) {
      decoder = load();
      loaded.set(format, decoder);
    }
    return (await decoder)(file, page);
  };
}

/** True when this Worker has a working OffscreenCanvas 2D context and createImageBitmap. */
function hasOffscreen2d(): boolean {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    return false;
  }
  try {
    return new OffscreenCanvas(1, 1).getContext("2d") !== null;
  } catch {
    return false;
  }
}

const offscreenKit: CanvasKit = {
  create: (width, height) => new OffscreenCanvas(width, height).getContext("2d"),
  toBlob: (context, type, quality) =>
    (context.canvas as OffscreenCanvas).convertToBlob(
      quality === undefined ? { type } : { type, quality },
    ),
};

const noResize: Resizer = () => Promise.reject(new Error("this tool does not resize"));

export function serveImage<Params, Code extends string>({
  plan,
  resize = noResize,
  decoders = {},
  encoders = {},
}: {
  readonly plan: PlanFn<Params, Code>;
  readonly resize?: Resizer;
  readonly decoders?: DecoderLoaders;
  /** Encoder hooks by format (ICO). */
  readonly encoders?: EncoderHooks<Params>;
}): void {
  const hook = hookDecoder(decoders);
  const env = hasOffscreen2d() ? canvasEnv(offscreenKit, resize, hook) : null;
  serve<ImageOps<Params, Code> & OpMap<ImageOps<Params, Code>>>({
    process: async (job, { signal }) => ({
      outcome: env
        ? await processImage(job, env, plan, signal, encoders)
        : failure("canvas-unavailable", "no OffscreenCanvas 2D in this Worker"),
    }),
    resize: async ({ pixels, to }, { signal }) => {
      const value = await resize(pixels, to, signal);
      return { outcome: { ok: true, value }, transfer: [value.data.buffer] };
    },
    decode: async ({ file, format, page }) => {
      const outcome = await hook(file, format, page);
      return outcome.ok ? { outcome, transfer: [outcome.value.pixels.data.buffer] } : { outcome };
    },
  });
}
