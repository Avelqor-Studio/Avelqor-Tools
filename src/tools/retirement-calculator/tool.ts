import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./state";

// Transparent assumptions, dated official sources and no recommended return or inflation
// figure; no country scheme by name. The island is the shared growth shell (RetirementCalculator.svelte).
const tool: ToolMeta = {
  id: "retirement-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "retirement-calculator" },
  strings: ["ci", "gr", "ln", "rt"],
  related: [
    "investment-calculator",
    "compound-interest",
    "savings-goal-calculator",
    "dividend-calculator",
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
  tile: "retirement-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
