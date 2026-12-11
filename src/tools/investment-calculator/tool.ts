import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./state";

// The island is the shared growth shell with this tool's fields (InvestmentCalculator.svelte).
// `related`: compound interest for a bank account, retirement for withdrawals, savings goal for a
// target, dividends for the income a portfolio pays (3–6 live related tools).
const tool: ToolMeta = {
  id: "investment-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "investment-calculator" },
  strings: ["ci", "gr", "iv", "ln"],
  related: [
    "compound-interest",
    "retirement-calculator",
    "savings-goal-calculator",
    "dividend-calculator",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "investment-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
