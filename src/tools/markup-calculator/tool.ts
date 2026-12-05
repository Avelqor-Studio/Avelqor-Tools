import { pricingExample } from "../profit-margin-calculator/pricing-example";
import { PRICING_STRINGS, STATE_KEYS } from "../profit-margin-calculator/pricing-tool";
import type { ToolMeta } from "../types";

// The island is the shared pricing shell (src/tools/profit-margin-calculator/) with the
// markup basis. `related`: the profit margin, break-even and VAT pages, the other live Business
// tools (3–6 once the hub has 4 live tools).
const tool: ToolMeta = {
  id: "markup-calculator",
  category: "business",
  release: 1,
  slugs: { en: "markup-calculator", ar: "markup-calculator" },
  strings: PRICING_STRINGS,
  related: ["profit-margin-calculator", "break-even-calculator", "vat-calculator"],
  nextStep: null,
  example: pricingExample("markup", "markup calculator"),
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "markup-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
