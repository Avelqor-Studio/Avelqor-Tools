// The ICO Worker: the converter's pipeline with pica, which only
// ICO output needs (the largest size is resized from the padded image, each smaller size from
// that one), and the ICO encoder hook. Pages that
// write ICO start it instead of worker.ts; the hub starts it only for ICO output.
import { encodeIco } from "../../lib/image/ico";
import { picaResize } from "../../lib/image/pica";
import { serveImage } from "../../lib/image/serve";
import { keepSize } from "./pipeline";

serveImage({
  plan: keepSize,
  resize: picaResize,
  decoders: { tiff: () => import("../../lib/image/decoders/tiff").then((m) => m.decodeTiff) },
  encoders: { ico: encodeIco },
});
