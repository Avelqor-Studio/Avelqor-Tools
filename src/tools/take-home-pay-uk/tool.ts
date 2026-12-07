import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./take-home-tool";

// UK only, the current tax year only: the rules live in src/data/payroll/gb.json and load in the
// browser after hydration (src/lib/payroll/load.ts), never in the page's initial JS. English only.
// `related`: the finance pages a salary feeds into (saving, a mortgage, a loan, retirement) and
// inflation, for what pay is worth over time. `nextStep: null`: no live tool takes a monthly income
// as an input, so passing the result on would not fill anything in. `sensitiveKeys: []`, as on the
// other finance pages: the fragment never leaves the browser (analytics drops it) unless the user
// copies the link, and a link without the pay would not reproduce the result. Tile and glyph are the
// loan calculator's (no new art).
const tool: ToolMeta = {
  id: "take-home-pay-uk",
  category: "finance",
  release: 1,
  slugs: { en: "uk-take-home-pay-calculator" },
  strings: ["th", "ln"],
  related: [
    "savings-goal-calculator",
    "mortgage-calculator",
    "personal-loan-calculator",
    "retirement-calculator",
    "inflation-calculator",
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
