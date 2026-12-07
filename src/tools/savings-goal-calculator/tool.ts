import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./state";

// The compound interest engine in reverse ("how much to save each month"). There is no
// `/savings-calculator/` page: the compound interest page covers plain savings. The island is the shared growth shell (SavingsGoalCalculator.svelte). `related`: compound interest
// (watch savings grow), the mortgage and car loan pages (save a deposit or borrow), investment, and UK
// take-home pay (what there is to save from).
const tool: ToolMeta = {
  id: "savings-goal-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "savings-goal-calculator" },
  strings: ["ci", "gr", "ln", "sg"],
  related: [
    "compound-interest",
    "mortgage-calculator",
    "car-loan-calculator",
    "investment-calculator",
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
  tile: "savings-goal-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
