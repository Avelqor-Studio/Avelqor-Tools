import type { ToolMeta } from "../types";
import { inflationExample } from "./inflation-example";
import { STATE_KEYS } from "./inflation-tool";

// USD, EUR and GBP only: the currencies with a dated official index in the CPI dataset. The island is InflationCalculator.svelte;
// the dataset loads with loadCpiDataset() after hydration, never in the page's initial JS.
// `related` (3–6 live tools): the investment and retirement calculators, which show
// results in today's money, compound interest and the savings goal calculator.
const tool: ToolMeta = {
  id: "inflation-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "inflation-calculator" },
  strings: ["in", "ln"],
  related: [
    "investment-calculator",
    "retirement-calculator",
    "compound-interest",
    "savings-goal-calculator",
  ],
  nextStep: null,
  example: inflationExample,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "inflation-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
