import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./word-tool";

// Words, characters, sentences, paragraphs, reading times and pages in a text, counted as it is
// typed. English only. No share link: the text never goes into the address. `related`: the date
// tools (a due date, the days left to a deadline), then tools for what is published with a text
// (images, photo data) and the QR code generator (a short text as a code).
const tool: ToolMeta = {
  id: "word-counter",
  category: "text",
  release: 1,
  slugs: { en: "word-counter" },
  strings: ["wc"],
  related: [
    "days-from-today",
    "days-between-dates",
    "image-resizer",
    "exif-remover",
    "qr-generator",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "whole-word",
  tile: "word-counter",
  needs: { worker: false, wasm: [] },
};

export default tool;
