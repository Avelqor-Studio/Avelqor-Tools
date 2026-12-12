import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./age-tool";
import { example } from "./example";

// An exact age from a date of birth, counted to today or another date. English only. `related`:
// the days between dates calculator (the same count between any two dates), the days from today
// calculator (a date a number of days away), the retirement calculator (it asks for your age),
// the inflation calculator (money in the year you were born), the savings goal calculator
// (saving towards a birthday) and the time card calculator.
const tool: ToolMeta = {
  id: "age-calculator",
  category: "time",
  release: 1,
  slugs: { en: "age-calculator" },
  strings: ["ag", "ln"],
  related: [
    "days-between-dates",
    "days-from-today",
    "retirement-calculator",
    "inflation-calculator",
    "savings-goal-calculator",
    "time-card-calculator",
  ],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "cake",
  tile: "age-calculator",
  needs: { worker: false, wasm: [] },
};

export default tool;
