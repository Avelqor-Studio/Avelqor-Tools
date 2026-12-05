import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./state";

// The island is the shared loan shell with this tool's fields (CarLoanCalculator.svelte). Tile and glyph are the loan calculator's (no new art).
const tool: ToolMeta = {
  id: "car-loan-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "car-loan-calculator" },
  strings: ["cl", "ln", "mg"],
  related: [
    "loan-calculator",
    "personal-loan-calculator",
    "mortgage-calculator",
    "compound-interest",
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
