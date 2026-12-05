// The page fallback of the image pipeline: for browsers whose Workers have no
// OffscreenCanvas. Decoding (createImageBitmap) and encoding (toBlob) are asynchronous in the
// browser; reading and writing pixels run here in strips with a yield between them, and the
// resize itself still runs in the Worker (`resize` operation), so pica never loads on the page, and
// so does a decoder hook (`decode` operation, TIFF).
// Loaded with import() on the first such file only.
import { type CanvasKit, canvasEnv, type HookDecoder } from "./canvas";
import type { ImageEnv } from "./pipeline";
import type { Resizer } from "./serve";

/** A macrotask break: lets input and paint run between strips. */
const yieldToMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const pageKit: CanvasKit = {
  create(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext("2d");
  },
  toBlob: (context, type, quality) =>
    new Promise((resolve) => (context.canvas as HTMLCanvasElement).toBlob(resolve, type, quality)),
  yieldToMain,
};

/** `decode` decodes hook formats (TIFF) in the Worker, so the decoder never loads on the page. */
export function pageEnv(resize: Resizer, decode: HookDecoder): ImageEnv {
  return canvasEnv(pageKit, resize, decode);
}
