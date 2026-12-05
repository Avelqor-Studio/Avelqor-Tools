import type { ToolMeta } from "../types";
import { pricingExample } from "./pricing-example";
import { PRICING_STRINGS, STATE_KEYS } from "./pricing-tool";

// It opens the Business hub (a hub publishes with its first live
// tool). The island is the shared pricing shell (PricingTool.svelte) with the margin basis; the
// markup page uses the same shell. `related`: the markup, break-even and VAT pages, the other live
// Business tools (3–6 once the hub has 4 live tools).
const tool: ToolMeta = {
  id: "profit-margin-calculator",
  category: "business",
  release: 1,
  slugs: { en: "profit-margin-calculator", ar: "profit-margin-calculator" },
  strings: PRICING_STRINGS,
  related: ["markup-calculator", "break-even-calculator", "vat-calculator"],
  nextStep: null,
  example: pricingExample("margin", "profit margin calculator"),
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "profit-margin-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
