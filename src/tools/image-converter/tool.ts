import type { ToolMeta } from "../types";
import { converterExample } from "./example";

// The image converter hub page: every input the converters take (JPG, PNG,
// WebP, GIF, BMP, AVIF, TIFF, SVG) to JPG, PNG, WebP or ICO, with its own content. It starts the
// ICO Worker (pica) only for ICO output.
const tool: ToolMeta = {
  id: "image-converter",
  category: "image",
  release: 1,
  slugs: { en: "image-converter" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: [
    "png-to-jpg",
    "webp-to-jpg",
    "png-to-webp",
    "svg-to-png",
    "png-to-ico",
    "image-resizer",
  ],
  nextStep: null,
  example: converterExample("image-converter"),
  // Files can't go in a share link, and the island keeps its settings in the page only.
  stateKeys: {},
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "files",
  icon: "arrow-right-left",
  tile: "image-convert",
  needs: { worker: true, wasm: [] },
};

export default tool;
