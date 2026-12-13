import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./gpa-tool";

// A GPA from letter grades and credits on a chosen letter scale, with a weighted GPA for honors
// and accelerated courses and a cumulative GPA with the GPA so far. English only. `related`: the
// grade and average calculators (the other school tools), then tools a student uses with it: the
// word counter (essays) and the date tools (the days left to an exam or a due date).
const tool: ToolMeta = {
  id: "gpa-calculator",
  category: "school",
  release: 1,
  slugs: { en: "gpa-calculator" },
  strings: ["gpa", "ln"],
  related: [
    "grade-calculator",
    "average-calculator",
    "word-counter",
    "days-from-today",
    "days-between-dates",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "gpa",
  icon: "calculator",
  tile: "gpa-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
