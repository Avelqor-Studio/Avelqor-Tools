import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// WebP to JPG: a preset of the image converter engine, with its own content.
// The island is the converter with this preset (src/tools/ToolIsland.astro); its Worker starts on the first
// file.
const tool: ToolMeta = {
  id: "webp-to-jpg",
  category: "image",
  release: 1,
  slugs: { en: "webp-to-jpg" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: [
    "webp-to-png",
    "png-to-jpg",
    "jpg-to-png",
    "image-resizer",
    "avif-to-jpg",
    "image-converter",
  ],
  nextStep: null,
  example: converterExample("webp-to-jpg"),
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
