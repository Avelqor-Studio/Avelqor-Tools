import type { ToolMeta } from "../types";
import { overtimeExample } from "./overtime-example";
import { STATE_KEYS } from "./overtime-tool";

// One workweek's overtime pay from the hours and the pay: the regular rate, the premium and the
// total. English only. `related`: the time card calculator (hours from clock times) and the
// take-home pay calculators (what is left of the pay after tax).
const tool: ToolMeta = {
  id: "overtime-calculator",
  category: "business",
  release: 1,
  slugs: { en: "overtime-calculator" },
  strings: ["gr.error.whole", "ln", "ot"],
  related: ["time-card-calculator", "take-home-pay-uk", "take-home-pay-au"],
  nextStep: null,
  example: overtimeExample,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "wage",
  icon: "timer",
  tile: "overtime-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
