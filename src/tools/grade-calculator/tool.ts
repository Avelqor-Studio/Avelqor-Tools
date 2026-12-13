import type { ToolMeta } from "../types";
import { example } from "./example";
import { STATE_KEYS } from "./grade-tool";

// A course grade from weighted graded work, and the score needed on a final exam, with the letter
// and 4.0-scale grade points on a chosen letter scale. English only. `related`: the GPA and
// average calculators (the other school tools), then tools a student uses with it: the word
// counter (essays), the date tools (the days left to an exam or a due date) and text compare
// (drafts).
const tool: ToolMeta = {
  id: "grade-calculator",
  category: "school",
  release: 1,
  slugs: { en: "grade-calculator" },
  strings: ["gc", "ln"],
  related: [
    "gpa-calculator",
    "average-calculator",
    "word-counter",
    "days-from-today",
    "days-between-dates",
    "text-compare",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  notice: "grades",
  icon: "calculator",
  tile: "grade-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
