import { ageOn } from "../../lib/time/age";
import { type CivilDate, parseIsoDate } from "../../lib/time/date";
import { dateText } from "../../lib/time/format";
import type { ExampleInputs, ToolExample } from "../types";
import { ageView } from "./age-tool";

// The worked example: the build runs each pair of fixed dates through the same engine and the
// same wording as the island, so no figure on the page is typed by hand and none depends on the
// day the site was built. Build time only.

/** Each case: the frontmatter keys of its date of birth and the date it is counted to. */
const CASES = {
  main: ["birth", "on"],
  monthEnd: ["monthEndBirth", "monthEndOn"],
  leap: ["leapBirth", "leapOn"],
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
    for (const [name, [birthKey, onKey]] of Object.entries(CASES)) {
      const birth = date(inputs, birthKey);
      const on = date(inputs, onKey);
      const age = ageOn(birth, on);
      const view = ageView(age, on, "en");
      out[name] = {
        birth: dateText(birth, "en"),
        on: dateText(on, "en"),
        years: age.span.years,
        age: view.age,
        totalMonths: view.totalMonths,
        totalWeeks: view.totalWeeks,
        totalDays: view.totalDays,
        nextDate: view.nextDate,
        nextIn: age.next.daysUntil,
        nextAge: age.next.age,
        born: view.born,
        anniversary: age.birthday,
      };
    }
    // Knowing only the birth year: the age is the difference of the years, or one less until
    // that year's birthday.
    const main = date(inputs, "birth");
    const on = date(inputs, "on");
    out["yearOnly"] = {
      year: main.year,
      after: on.year - main.year,
      before: on.year - main.year - 1,
    };
    return out;
  },
};
