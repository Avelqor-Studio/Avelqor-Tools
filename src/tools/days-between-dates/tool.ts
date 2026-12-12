import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./days-tool";
import { example } from "./example";

// The days from one date to another, in weeks, in years, months and days, and in weekdays.
// English only. `related`: the days from today calculator (the date a number of days away), the
// age calculator (the same count from a date of birth), the savings goal calculator (saving by a
// set date), the inflation calculator (prices between two dates) and the time card calculator.
const tool: ToolMeta = {
  id: "days-between-dates",
  category: "time",
  release: 1,
  slugs: { en: "days-between-dates" },
  strings: ["db", "ln"],
  related: [
    "days-from-today",
    "age-calculator",
    "savings-goal-calculator",
    "inflation-calculator",
    "time-card-calculator",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "calendar-range",
  tile: "days-between-dates",
  needs: { worker: false, wasm: [] },
};

export default tool;
