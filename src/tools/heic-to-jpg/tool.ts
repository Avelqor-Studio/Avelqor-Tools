import type { ToolMeta } from "../types";
import { example } from "./example";

// Not live in R1 (HEVC patents): release 2 keeps its page, island, Worker and WASM out
// of every R1 build. Its slug is provisional. The image resizer, the natural next step, is not
// registered yet. Related: every other
// live image tool while there are fewer than 4, checked at launch. The HEIC Worker
// loads libheif's WASM on the first conversion only.
const tool: ToolMeta = {
  id: "heic-to-jpg",
  category: "image",
  release: 2,
  slugs: { en: "heic-to-jpg" },
  strings: ["dropzone", "heic"],
  related: ["exif-remover"],
  nextStep: null,
  example,
  // Files can't go in a share link, and the island keeps format and quality in the page only.
  stateKeys: {},
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "files",
  icon: "file-image",
  tile: "image-convert",
  needs: { worker: true, wasm: ["libheif-js"] },
};

export default tool;
