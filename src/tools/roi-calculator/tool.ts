import type { ToolMeta } from "../types";
import { roiExample } from "./roi-example";
import { STATE_KEYS } from "./roi-tool";

// The island is the small finance shell with the ROI fields. `related` (3–6 live tools): the
// investment, compound interest, inflation and dividend calculators, and the break-even calculator.
const tool: ToolMeta = {
  id: "roi-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "roi-calculator", ar: "roi-calculator" },
  // The shell asks for one growth-shell key only, so the scope names it (as break-even).
  strings: ["gr.error.whole", "ln", "ri"],
  related: [
    "investment-calculator",
    "compound-interest",
    "inflation-calculator",
    "dividend-calculator",
    "break-even-calculator",
  ],
  nextStep: null,
  example: roiExample,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "roi-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
