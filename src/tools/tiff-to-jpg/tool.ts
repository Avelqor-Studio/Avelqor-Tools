import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// TIFF to JPG: a preset of the image converter engine, with its own content;
// UTIF decodes each page in the Worker, loaded on the first TIFF. The island is the converter
// with this preset (src/tools/ToolIsland.astro).
const tool: ToolMeta = {
  id: "tiff-to-jpg",
  category: "image",
  release: 1,
  slugs: { en: "tiff-to-jpg" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["png-to-jpg", "webp-to-jpg", "avif-to-jpg", "image-resizer", "image-converter"],
  nextStep: null,
  example: converterExample("tiff-to-jpg"),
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
