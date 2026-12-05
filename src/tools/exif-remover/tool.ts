import type { ToolMeta } from "../types";
import { example } from "./example";

// Slug `/exif-remover/`; the title lives in the content file.
// `nextStep`: the image resizer, for photos that are cleaned and then too large to share; its
// output carries no metadata either; files and settings aren't passed on. Related: the resizer
// and the converters people reach for after cleaning a photo; "heic-to-jpg" comes
// back when it is live.
const tool: ToolMeta = {
  id: "exif-remover",
  category: "image",
  release: 1,
  slugs: { en: "exif-remover" },
  strings: ["dropzone", "exif"],
  related: ["image-resizer", "png-to-jpg", "image-converter", "jpg-to-png"],
  nextStep: { to: "image-resizer" },
  example,
  // Files can't go in a share link, and the island keeps no other state.
  stateKeys: {},
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "files",
  icon: "exif-remove",
  tile: "exif-remove",
  needs: { worker: true, wasm: [] },
};

export default tool;
