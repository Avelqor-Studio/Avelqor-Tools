import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./state";

// The Arabic page uses the same slug as the English one.
// `related`: the three loan pages built on the same engine and compound interest;
// with 4 or more live finance tools the launch check wants 3–6 related ids.
// `nextStep` stays empty until a tool that takes these values is live. The tile is the custom
// loan tile: the "calculate" arrangement of src/tool-icons/RULES.md.
const tool: ToolMeta = {
  id: "loan-calculator",
  category: "finance",
  release: 1,
  slugs: { en: "loan-calculator", ar: "loan-calculator" },
  strings: ["ln"],
  related: [
    "mortgage-calculator",
    "personal-loan-calculator",
    "car-loan-calculator",
    "compound-interest",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "finance",
  icon: "calculator",
  tile: "loan-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
