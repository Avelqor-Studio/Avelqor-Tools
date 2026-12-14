import type { ToolMeta } from "../types";
import { vatExample } from "./vat-example";
import { NEXT_STEP, STATE_KEYS } from "./vat-tool";

// VAT only; GST and US sales tax are separate pages. Rates come from the tax rates dataset
// through loadTaxRates(), never in the page's initial JS. `related` (3–6
// once the Business hub has 4 live tools): the other three Business tools, then number to words
// (an invoice total written out in words). `nextStep`: the profit margin calculator, with the net
// amount as its price; the card names it by its own title, so no new chrome string needs an
// Arabic review.
const tool: ToolMeta = {
  id: "vat-calculator",
  category: "business",
  release: 1,
  slugs: { en: "vat-calculator", ar: "vat-calculator" },
  strings: ["vt", "ln"],
  related: [
    "profit-margin-calculator",
    "markup-calculator",
    "break-even-calculator",
    "number-to-words",
  ],
  nextStep: NEXT_STEP,
  example: vatExample,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "tax",
  icon: "calculator",
  tile: "vat-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
