// The image converter's Worker: the shared pipeline with
// a plan that keeps the size, so no resizer and no pica. The TIFF decoder (utif2) loads on the
// first TIFF only. Started by the island on the first file.
import { serveImage } from "../../lib/image/serve";
import { keepSize } from "./pipeline";

serveImage({
  plan: keepSize,
  decoders: { tiff: () => import("../../lib/image/decoders/tiff").then((m) => m.decodeTiff) },
});
