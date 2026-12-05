import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// AVIF to PNG: a preset of the image converter engine, with its own content;
// the browser decodes AVIF where it can. The island is the converter with this preset
// (src/tools/ToolIsland.astro).
const tool: ToolMeta = {
  id: "avif-to-png",
  category: "image",
  release: 1,
  slugs: { en: "avif-to-png" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["avif-to-jpg", "webp-to-png", "jpg-to-png", "image-resizer", "image-converter"],
  nextStep: null,
  example: converterExample("avif-to-png"),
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
