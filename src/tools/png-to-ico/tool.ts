import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// PNG to ICO: a preset of the image converter engine, with its own content;
// its Worker is the ICO Worker, the only converter Worker with pica. The island is
// the converter with this preset (src/tools/ToolIsland.astro).
const tool: ToolMeta = {
  id: "png-to-ico",
  category: "image",
  release: 1,
  slugs: { en: "png-to-ico" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["svg-to-png", "png-to-webp", "png-to-jpg", "image-resizer", "image-converter"],
  nextStep: null,
  example: converterExample("png-to-ico"),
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
