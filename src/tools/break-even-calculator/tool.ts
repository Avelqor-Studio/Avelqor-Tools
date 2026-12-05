import type { ToolMeta } from "../types";
import { breakEvenExample } from "./break-even-example";
import { STATE_KEYS } from "./break-even-tool";

// Business break-even only. The island is the small finance shell with the break-even fields.
// `related`: the Business hub has fewer than 4 live tools, so every other one (the
// profit margin and markup calculators), plus the ROI calculator.
const tool: ToolMeta = {
  id: "break-even-calculator",
  category: "business",
  release: 1,
  slugs: { en: "break-even-calculator", ar: "break-even-calculator" },
  // The shell asks for one growth-shell key only, so the scope names it (no other `gr` key
  // has an Arabic translation).
  strings: ["be", "gr.error.whole", "ln"],
  related: ["profit-margin-calculator", "markup-calculator", "roi-calculator"],
  nextStep: null,
  example: breakEvenExample,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "break-even-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
