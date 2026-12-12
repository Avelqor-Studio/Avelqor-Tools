import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./compare-tool";
import { example } from "./example";

// Two texts compared line by line, with the changed words marked inside changed lines. English
// only. No share link: the texts never go into the address. `related`: the word counter and number
// to words (the other text tools), then the date tools (when a revised payment term or notice period ends, and
// the days between two dates in a contract).
const tool: ToolMeta = {
  id: "text-compare",
  category: "text",
  release: 1,
  slugs: { en: "text-compare" },
  strings: ["tx"],
  related: ["word-counter", "number-to-words", "days-from-today", "days-between-dates"],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "diff",
  tile: "text-compare",
  needs: { worker: false, wasm: [] },
};

export default tool;
