import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./word-tool";

// Words, characters, sentences, paragraphs, reading times and pages in a text, counted as it is
// typed. English only. No share link: the text never goes into the address. `related`: text
// compare and number to words (the other text tools), days from today (a due date), the grade
// calculator (essays are graded work), then tools for what is published with a text (images, photo
// data).
const tool: ToolMeta = {
  id: "word-counter",
  category: "text",
  release: 1,
  slugs: { en: "word-counter" },
  strings: ["wc"],
  related: [
    "text-compare",
    "number-to-words",
    "days-from-today",
    "grade-calculator",
    "image-resizer",
    "exif-remover",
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
