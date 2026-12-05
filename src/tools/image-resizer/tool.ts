import type { ToolMeta } from "../types";
import { example } from "./example";

// Slug `/resize-image/`; the tool id stays `image-resizer` (ids are stable). Related: WebP for a smaller file,
// the converters and the EXIF remover. The Worker loads pica on the first file
// only; pica's WASM is inline, so `needs.wasm` stays empty.
const tool: ToolMeta = {
  id: "image-resizer",
  category: "image",
  release: 1,
  slugs: { en: "resize-image" },
  strings: ["dropzone", "image", "resize"],
  related: ["png-to-webp", "image-converter", "png-to-jpg", "exif-remover"],
  // A resized PNG or JPG gets smaller again as WebP. Files and
  // settings aren't passed on.
  nextStep: { to: "png-to-webp", label: "nextStep.toWebp" },
  example,
  // Files can't go in a share link, and the island keeps its settings in the page only.
  stateKeys: {},
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "files",
  icon: "scaling",
  tile: "image-resize",
  needs: { worker: true, wasm: [] },
};

export default tool;
