import { type CivilDate, parseIsoDate } from "../../lib/time/date";
import { dateText } from "../../lib/time/format";
import type { ExampleInputs, ToolExample } from "../types";
import { countDays, daysView } from "./days-tool";

// The worked example: the build runs each pair of fixed dates through the same engine and the
// same wording as the island, so no figure on the page is typed by hand and none depends on the
// day the site was built. Build time only.

/** Each case: the frontmatter keys of its start and end dates. */
const CASES = {
  main: ["start", "end"],
  monthEnd: ["monthEndStart", "monthEndEnd"],
  common: ["commonStart", "commonEnd"],
  leap: ["leapStart", "leapEnd"],
} as const;

function date(inputs: ExampleInputs, key: string): CivilDate {
  const value = inputs[key];
  const parsed = typeof value === "string" ? parseIsoDate(value) : null;
  if (!parsed) throw new Error(`example input "${key}" must be a date written YYYY-MM-DD`);
  return parsed;
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const out: Record<string, unknown> = {};
    for (const [name, [startKey, endKey]] of Object.entries(CASES)) {
      const start = date(inputs, startKey);
      const end = date(inputs, endKey);
      const count = countDays(start, end, false);
      const view = daysView(count, "en");
      const both = daysView(countDays(start, end, true), "en");
      out[name] = {
        start: dateText(start, "en"),
        end: dateText(end, "en"),
        startDay: dateText(start, "en", true),
        endDay: dateText(end, "en", true),
        days: view.days,
        weeks: view.weeks,
        span: view.span,
        weekdays: view.weekdays,
        both: both.days,
        bothWeekdays: both.weekdays,
      };
    }
    return out;
  },
};
