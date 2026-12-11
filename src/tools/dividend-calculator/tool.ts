import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./dividend-tool";
import { example } from "./example";

// The island is the shared growth shell with this tool's fields (DividendCalculator.svelte).
// `related`: the investment calculator for total growth, compound interest for a bank account,
// retirement for living off the income, ROI for the return including dividends, inflation for
// what the income will buy (3–6 live related tools).
const tool: ToolMeta = {
  id: "dividend-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "dividend-calculator" },
  strings: ["ci", "gr", "iv.initialAmount", "iv.totalContributions.hint", "ln", "dv"],
  related: [
    "investment-calculator",
    "compound-interest",
    "retirement-calculator",
    "roi-calculator",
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
  tile: "dividend-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
