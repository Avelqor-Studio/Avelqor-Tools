// SVG decoded on the page: Workers can't decode SVG, so the
// island draws it once, at the output size, and hands the Worker an ImageBitmap. The SVG is drawn
// as an image (`<img>` from a `blob:` URL), where browsers run no script and fetch nothing it
// references; the page CSP's `img-src` allows `blob:`. Loaded with import() on the first SVG.
import type { Size } from "./pixels";

export type RasterCode =
  /** The browser could not load the SVG as an image (malformed markup). */
  | "damaged"
  /** The drawn canvas can't be read back (a tainting feature such as foreignObject). */
  | "svg-tainted"
  /** No canvas of this size in this browser. */
  | "too-large-for-browser";

function load(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** `file` drawn at `size` with its transparency, as an ImageBitmap for the Worker. */
export async function rasterizeSvg(
  file: Blob,
  size: Size,
): Promise<{ ok: true; value: ImageBitmap } | { ok: false; code: RasterCode }> {
  // The type is set here: a picked file may have none, and an <img> needs it to read SVG.
  const url = URL.createObjectURL(new Blob([file], { type: "image/svg+xml" }));
  try {
    const image = await load(url);
    if (!image) return { ok: false, code: "damaged" };
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return { ok: false, code: "too-large-for-browser" };
    context.drawImage(image, 0, 0, size.width, size.height);
    try {
      // Throws on a tainted canvas; reads back the far corner as a size check too.
      context.getImageData(size.width - 1, size.height - 1, 1, 1);
    } catch (error) {
      return {
        ok: false,
        code:
          error instanceof DOMException && error.name === "SecurityError"
            ? "svg-tainted"
            : "too-large-for-browser",
      };
    }
    const bitmap = await createImageBitmap(canvas, { premultiplyAlpha: "none" });
    canvas.width = 0;
    canvas.height = 0;
    return { ok: true, value: bitmap };
  } catch {
    return { ok: false, code: "too-large-for-browser" };
  } finally {
    URL.revokeObjectURL(url);
  }
}
