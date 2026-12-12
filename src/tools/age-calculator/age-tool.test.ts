import { describe, expect, it } from "vitest";
import { parseIsoDate } from "../../lib/time/date";
import { dateText, weekdayText } from "../../lib/time/format";
import { type AgeDraft, codec, defaultDraft, evaluate, readFragment } from "./age-tool";
import { example } from "./example";

const day = (text: string) => {
  const date = parseIsoDate(text);
  if (!date) throw new Error(text);
  return date;
};
const TODAY = day("2026-12-12");
const view = (draft: Partial<AgeDraft>, today = TODAY) => {
  const outcome = evaluate({ ...defaultDraft(), ...draft }, today, "en");
  if (outcome.ok !== true) throw new Error("expected an age");
  return outcome.view;
};
const errors = (draft: Partial<AgeDraft>, today: typeof TODAY | null = TODAY) => {
  const outcome = evaluate({ ...defaultDraft(), ...draft }, today, "en");
  if (outcome.ok !== false) throw new Error("expected errors");
  return Object.fromEntries(outcome.errors);
};

describe("age page state", () => {
  it("opens on 15 May 1990, counted to today once today is known", () => {
    expect(defaultDraft()).toEqual({ birth: "1990-05-15", on: "" });
    expect(evaluate(defaultDraft(), null, "en")).toEqual({ ok: "pending" });
    // 15 May 1990 to 12 December 2026, worked by hand in the engine tests.
    expect(view({})).toEqual({
      age: "36 years, 6 months and 27 days",
      counted: "Counted to Saturday, December 12, 2026.",
      totalMonths: "438 months and 27 days",
      totalWeeks: "1,908 weeks and 4 days",
      totalDays: "13,360 days",
      nextDate: "Saturday, May 15, 2027",
      nextDetail: "In 154 days, at age 37.",
      birthday: null,
      born: "Tuesday",
    });
  });

  it("uses the Age on date when one is entered, and words one of each unit", () => {
    expect(view({ birth: "2025-11-11", on: "2026-12-12" })).toMatchObject({
      age: "1 year, 1 month and 1 day",
      totalMonths: "13 months and 1 day",
      totalWeeks: "56 weeks and 4 days",
      totalDays: "396 days",
    });
    expect(view({ birth: "2025-12-13", on: "2026-12-12" }).nextDetail).toBe("In 1 day, at age 1.");
  });

  it("says when the date is a birthday", () => {
    expect(view({ birth: "2000-02-29", on: "2027-02-28" })).toMatchObject({
      age: "27 years, 0 months and 0 days",
      birthday: "February 28, 2027 is a birthday: age 27.",
      nextDate: "Tuesday, February 29, 2028",
      nextDetail: "In 366 days, at age 28.",
    });
  });

  it("puts each issue on its field", () => {
    expect(errors({ birth: "" })).toEqual({
      birth: "Enter a real date of birth, with a year from 1 to 9999.",
    });
    expect(errors({ birth: "2023-02-29", on: "12/12/2026" })).toEqual({
      birth: "Enter a real date of birth, with a year from 1 to 9999.",
      on: "Enter a real date with a year from 1 to 9999, or leave it empty for today.",
    });
    expect(errors({ birth: "2026-12-13", on: "2026-12-12" })).toEqual({
      on: "The Age on date is before the date of birth. Enter a later date.",
    });
    expect(errors({ birth: "2026-12-13" })).toEqual({
      birth:
        "The date of birth is in the future. Enter an earlier date, or enter a later date in Age on.",
    });
    // An invalid date of birth is reported before today is known.
    expect(errors({ birth: "" }, null)).toHaveProperty("birth");
  });

  it("writes dates with the month as a word, Western digits and no time-zone shift", () => {
    expect(dateText(day("0005-03-07"), "en")).toBe("March 7, 5");
    expect(dateText(day("9999-12-31"), "en", true)).toBe("Friday, December 31, 9999");
    expect([1, 7].map((n) => weekdayText(n, "en"))).toEqual(["Monday", "Sunday"]);
  });

  it("reads a shared link, and flags a value that is not valid", () => {
    expect(readFragment("#v=1&b=2001-09-11&a=2026-01-01")).toEqual({
      draft: { birth: "2001-09-11", on: "2026-01-01" },
      invalid: false,
    });
    expect(codec.encode({ ...codec.defaults, birth: "2001-09-11" })).toBe("v=1&b=2001-09-11");
    expect(readFragment(`#v=1&b=${"9".repeat(11)}`).invalid).toBe(true);
    // Not a real date: replaced, and flagged.
    expect(readFragment("#v=1&b=hello&a=2023-02-29")).toEqual({
      draft: { birth: "1990-05-15", on: "" },
      invalid: true,
    });
    expect(readFragment("#v=1&b=2000-02-29")).toEqual({
      draft: { birth: "2000-02-29", on: "" },
      invalid: false,
    });
  });
});

describe("worked example", () => {
  it("computes every figure from the fixed dates", () => {
    const result = example.compute({
      birth: "1990-05-15",
      on: "2026-12-12",
      monthEndBirth: "1990-01-31",
      monthEndOn: "2026-02-28",
      leapBirth: "2000-02-29",
      leapOn: "2027-02-28",
    }) as Record<string, Record<string, unknown>>;
    expect(result["main"]).toMatchObject({
      birth: "May 15, 1990",
      on: "December 12, 2026",
      age: "36 years, 6 months and 27 days",
      totalDays: "13,360 days",
      nextDate: "Saturday, May 15, 2027",
      nextIn: 154,
      nextAge: 37,
      born: "Tuesday",
    });
    expect(result["monthEnd"]).toMatchObject({ age: "36 years, 1 month and 0 days" });
    expect(result["leap"]).toMatchObject({ anniversary: true, nextAge: 28 });
    expect(result["yearOnly"]).toEqual({ year: 1990, after: 36, before: 35 });
  });
});
