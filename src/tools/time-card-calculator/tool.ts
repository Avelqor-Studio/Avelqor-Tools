import type { ToolMeta } from "../types";
import { timeCardExample } from "./timecard-example";
import { STATE_KEYS } from "./timecard-tool";

// A week of clock times to hours, overtime and gross pay. English only. `related`: the overtime
// calculator (pay from hours, a salary or a bonus), the take-home pay calculators (what is left
// of the gross pay) and the savings goal calculator.
const tool: ToolMeta = {
  id: "time-card-calculator",
  category: "business",
  release: 1,
  slugs: { en: "time-card-calculator" },
  strings: ["tc", "ln"],
  related: [
    "overtime-calculator",
    "take-home-pay-uk",
    "take-home-pay-au",
    "savings-goal-calculator",
  ],
  nextStep: null,
  example: timeCardExample,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "wage",
  icon: "clock",
  tile: "time-card-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
