import type { ToolMeta } from "../types";
import { example } from "./example";
import { NEXT_STEP, SENSITIVE_KEYS, STATE_KEYS } from "./state";

// Slug `/compound-interest-calculator/`; the title lives in the content file. `nextStep`: the investment calculator, with the same values.
// `related`: the savings family on the same engine and the dividend calculator, then the loan
// pages, interest seen from the borrower's side; a live tool needs 3–6 related tools at launch (SITE_LIVE=true).
const tool: ToolMeta = {
  id: "compound-interest",
  category: "finance",
  release: 1,
  slugs: { en: "compound-interest-calculator", ar: "compound-interest-calculator" },
  strings: ["ci"],
  related: [
    "investment-calculator",
    "savings-goal-calculator",
    "retirement-calculator",
    "dividend-calculator",
    "loan-calculator",
    "mortgage-calculator",
  ],
  nextStep: NEXT_STEP,
  // A page in another locale writes the two choices through their UI strings. Here and
  // not in example.ts, which the island imports for its formats: no client chunk carries them.
  example: {
    ...example,
    choices: { "example.compounding": "ci.compounding", "example.timing": "ci.timing" },
  },
  stateKeys: STATE_KEYS,
  sensitiveKeys: SENSITIVE_KEYS,
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "compound-interest",
  needs: { worker: false, wasm: [] },
};

export default tool;
