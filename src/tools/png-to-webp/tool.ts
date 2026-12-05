import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// PNG to WebP: a preset of the image converter engine, with its own content.
// The island is the converter with this preset (src/tools/ToolIsland.astro); its Worker starts on the first
// file.
const tool: ToolMeta = {
  id: "png-to-webp",
  category: "image",
  release: 1,
  slugs: { en: "png-to-webp" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["webp-to-png", "webp-to-jpg", "png-to-jpg", "image-resizer", "image-converter"],
  nextStep: null,
  example: converterExample("png-to-webp"),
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
