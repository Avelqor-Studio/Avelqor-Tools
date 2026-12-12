import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./words-tool";

// A number written out in English words, as an amount of money or as a check's amount line.
// English only. `related`: the other text tools, the VAT calculator (an invoice total is what gets
// written out in words) and days from today (the invoice's due date).
const tool: ToolMeta = {
  id: "number-to-words",
  category: "text",
  release: 1,
  slugs: { en: "number-to-words" },
  strings: ["nw", "ln"],
  related: ["word-counter", "text-compare", "vat-calculator", "days-from-today"],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "words",
  icon: "letter-text",
  tile: "number-to-words",
  needs: { worker: false, wasm: [] },
};

export default tool;
