import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./average-tool";
import { example } from "./example";

// The mean, median, mode, range, count and sum of a list of numbers, and a weighted average of
// values and their weights. English only. `related`: the other school tools, then tools a student
// uses with it: the word counter (essays), number to words (the other number tool) and days
// between dates (deadlines).
const tool: ToolMeta = {
  id: "average-calculator",
  category: "school",
  release: 1,
  slugs: { en: "average-calculator" },
  strings: ["av", "ln"],
  related: [
    "grade-calculator",
    "gpa-calculator",
    "word-counter",
    "number-to-words",
    "days-between-dates",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "calculator",
  tile: "average-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
