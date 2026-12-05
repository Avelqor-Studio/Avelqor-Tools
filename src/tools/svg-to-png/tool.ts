import { converterExample } from "../image-converter/example";
import type { ToolMeta } from "../types";

// SVG to PNG: a preset of the image converter engine, with its own content;
// the SVG is drawn on the page at the chosen size. The island is the converter
// with this preset (src/tools/ToolIsland.astro). Next step: PNG to ICO, for an icon from the new
// PNG; files and settings aren't passed on.
const tool: ToolMeta = {
  id: "svg-to-png",
  category: "image",
  release: 1,
  slugs: { en: "svg-to-png" },
  strings: ["convert", "dropzone", "image", "resize"],
  related: ["png-to-jpg", "png-to-webp", "png-to-ico", "image-resizer", "image-converter"],
  nextStep: { to: "png-to-ico", label: "nextStep.toIco" },
  example: converterExample("svg-to-png"),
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
