import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./take-home-tool";

// Australia only, the current income year only: the rules live in src/data/payroll/au.json and load
// in the browser after hydration (src/lib/payroll/load-au.ts), never in the page's initial JS.
// English only, always in Australian dollars. `related`: the finance pages a salary feeds into
// (saving, a mortgage, a loan, retirement, a car loan); the inflation calculator is left out
// because it has no Australian price data. `nextStep: null`: no live tool takes a take-home pay as
// an input, so passing the result on would not fill anything in. `sensitiveKeys: []`, as on the
// other finance pages: the fragment never leaves the browser (analytics drops it) unless the user
// copies the link, and a link without the pay would not reproduce the result. Tile and glyph are
// the UK calculator's.
const tool: ToolMeta = {
  id: "take-home-pay-au",
  category: "finance",
  release: 1,
  slugs: { en: "au-take-home-pay-calculator" },
  strings: ["th", "ta", "ln"],
  related: [
    "savings-goal-calculator",
    "mortgage-calculator",
    "personal-loan-calculator",
    "retirement-calculator",
    "car-loan-calculator",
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
