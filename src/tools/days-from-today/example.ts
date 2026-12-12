import { addMonths, type CivilDate, daysBetween, parseIsoDate } from "../../lib/time/date";
import { dateText } from "../../lib/time/format";
import type { ExampleInputs, ToolExample } from "../types";
import { type Direction, daysText, daysView, moveDate } from "./days-tool";

// The worked example: the build runs a fixed start date through the same engine and the same
// wording as the island, so no figure on the page is typed by hand and none depends on the day
// the site was built. Build time only.

/** Each case: the frontmatter key of its number of days, the direction and weekdays only. */
const CASES = {
  main: ["days", "add", false],
  business: ["days", "add", true],
  back: ["backDays", "subtract", false],
  short: ["shortWeekdays", "add", true],
} as const satisfies Record<string, readonly [string, Direction, boolean]>;

/** "3 months is not 90 days": each case's start date key. */
const MONTH_CASES = { monthsA: "start", monthsB: "monthsStart" } as const;

function date(inputs: ExampleInputs, key: string): CivilDate {
  const value = inputs[key];
  const parsed = typeof value === "string" ? parseIsoDate(value) : null;
  if (!parsed) throw new Error(`example input "${key}" must be a date written YYYY-MM-DD`);
  return parsed;
}

function whole(inputs: ExampleInputs, key: string): number {
  const value = inputs[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`example input "${key}" must be a whole number of 0 or more`);
  }
  return value;
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const out: Record<string, unknown> = {};
    const start = date(inputs, "start");
    for (const [name, [daysKey, direction, weekdays]] of Object.entries(CASES)) {
      const move = moveDate(start, whole(inputs, daysKey), direction, weekdays);
      if (!move) throw new Error(`example case "${name}" falls outside years 1 to 9999`);
      const view = daysView(move, false, "en");
      out[name] = {
        start: dateText(start, "en"),
        startDay: dateText(start, "en", true),
        date: view.date,
        count: view.count,
        days: view.days,
        weeks: view.weeks,
      };
    }
    const months = whole(inputs, "months");
    for (const [name, key] of Object.entries(MONTH_CASES)) {
      const from = date(inputs, key);
      const to = addMonths(from, months);
      out[name] = {
        start: dateText(from, "en"),
        end: dateText(to, "en"),
        days: daysText(daysBetween(from, to), "en"),
      };
    }
    return out;
  },
};
