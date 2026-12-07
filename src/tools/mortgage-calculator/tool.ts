import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./state";

// The island is the shared loan shell with this tool's fields (MortgageCalculator.svelte). The
// tile and glyph are the loan calculator's (no mortgage tile in the set; no new art).
const tool: ToolMeta = {
  id: "mortgage-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "mortgage-calculator" },
  strings: ["ln", "mg"],
  related: [
    "loan-calculator",
    "compound-interest",
    "personal-loan-calculator",
    "car-loan-calculator",
    "take-home-pay-uk",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "loan-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
