import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// JPG to PNG: a preset of the image converter engine, with its own content.
// The island is the converter with this preset (src/tools/ToolIsland.astro); its Worker starts on the first
// file.
const tool: ToolMeta = {
  id: "jpg-to-png",
  category: "image",
  release: 1,
  slugs: { en: "jpg-to-png" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["png-to-jpg", "webp-to-png", "png-to-webp", "image-resizer", "image-converter"],
  nextStep: null,
  example: converterExample("jpg-to-png"),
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
