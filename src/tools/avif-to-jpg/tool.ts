import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// AVIF to JPG: a preset of the image converter engine, with its own content;
// the browser decodes AVIF where it can. The island is the converter with this preset
// (src/tools/ToolIsland.astro).
const tool: ToolMeta = {
  id: "avif-to-jpg",
  category: "image",
  release: 1,
  slugs: { en: "avif-to-jpg" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["avif-to-png", "webp-to-jpg", "png-to-jpg", "image-resizer", "image-converter"],
  nextStep: null,
  example: converterExample("avif-to-jpg"),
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
