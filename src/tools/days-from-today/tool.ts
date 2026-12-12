import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./days-tool";
import { example } from "./example";

// The date a number of days, or weekdays, before or after today or another date. English only.
// `related`: the days between dates calculator (the count between two known dates), the age
// calculator (a date of birth to today), the savings goal calculator (saving by a set date) and
// the time card calculator, the other tool about time.
const tool: ToolMeta = {
  id: "days-from-today",
  category: "time",
  release: 1,
  slugs: { en: "days-from-today" },
  strings: ["df", "ln"],
  related: [
    "days-between-dates",
    "age-calculator",
    "savings-goal-calculator",
    "time-card-calculator",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "calendar-plus",
  tile: "days-from-today",
  needs: { worker: false, wasm: [] },
};

export default tool;
