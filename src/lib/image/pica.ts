// High-quality downscaling and upscaling with pica, imported only by a
// Worker: `pica_main` has no embedded Worker source, and `features: ['js', 'wasm']` keeps pica from
// starting Workers of its own. Its WASM is inline, so the built Worker script gets
// 'wasm-unsafe-eval' from scripts/headers.ts and no .wasm file ships; without WASM pica uses JS.
import Pica from "pica/pica_main";
import type { Pixels, Size } from "./pixels";

let instance: ReturnType<typeof Pica> | null = null;

/** `pixels` resized to `to` with pica's default filter (mks2013). The source buffer is left as is. */
export async function picaResize(pixels: Pixels, to: Size): Promise<Pixels> {
  instance ??= Pica({ features: ["js", "wasm"] });
  const out = await instance.resizeBuffer({
    src: pixels.data,
    width: pixels.width,
    height: pixels.height,
    toWidth: to.width,
    toHeight: to.height,
  });
  const data = new Uint8ClampedArray(out.buffer as ArrayBuffer, out.byteOffset, out.byteLength);
  return { data, width: to.width, height: to.height };
}
