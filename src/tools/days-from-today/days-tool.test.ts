import { describe, expect, it } from "vitest";
import {
  addMonths,
  type CivilDate,
  daysBetween,
  fromEpochDay,
  parseIsoDate,
} from "../../lib/time/date";
import {
  codec,
  type DaysDraft,
  defaultDraft,
  evaluate,
  MAX_DAYS,
  moveDate,
  readFragment,
} from "./days-tool";
import { example } from "./example";

const day = (text: string) => {
  const date = parseIsoDate(text);
  if (!date) throw new Error(text);
  return date;
};
const TODAY = day("2026-12-12");
const outcome = (draft: Partial<DaysDraft>, today: CivilDate | null = TODAY) =>
  evaluate({ ...defaultDraft(), ...draft }, today, "en");
const view = (draft: Partial<DaysDraft>, today: CivilDate | null = TODAY) => {
  const result = outcome(draft, today);
  if (result.ok !== true) throw new Error("expected a date");
  return result.view;
};
const errors = (draft: Partial<DaysDraft>) => {
  const result = outcome(draft);
  if (result.ok !== false) throw new Error("expected errors");
  return Object.fromEntries(result.errors);
};

describe("MAX_DAYS", () => {
  it("is the days from January 1, 1 to December 31, 9999", () => {
    // Worked by hand: 9,999 years of 365 days plus the leap days among them, 2,499 years
    // divisible by 4, less 99 centuries, plus 24 divisible by 400: 3,649,635 + 2,424 = 3,652,059
    // dates, so 3,652,058 days from the first to the last.
    expect(MAX_DAYS).toBe(3_652_058);
  });
});

describe("moveDate", () => {
  it("counts the start date as day 0", () => {
    // Worked by hand from Friday, January 15, 2027: 16 days to the end of January, 28 in
    // February and 31 in March make 75, so 90 days is April 15, 12 weeks and 6 days, a Thursday.
    expect(moveDate(day("2027-01-15"), 90, "add", false)).toMatchObject({
      date: day("2027-04-15"),
      days: 90,
    });
    // 15 days back is December 31, 15 more is December 16, 2026.
    expect(moveDate(day("2027-01-15"), 30, "subtract", false)?.date).toEqual(day("2026-12-16"));
    expect(moveDate(day("2027-01-15"), 1, "add", false)?.date).toEqual(day("2027-01-16"));
    expect(moveDate(day("2027-01-15"), 0, "subtract", false)?.date).toEqual(day("2027-01-15"));
    // A February 29 in the period is a day like any other.
    expect(moveDate(day("2028-02-28"), 2, "add", false)?.date).toEqual(day("2028-03-01"));
  });

  it("counts weekdays from the day after the start date, both ways", () => {
    // 90 weekdays are 18 whole weeks of 5, so 126 calendar days from a Friday to a Friday.
    expect(moveDate(day("2027-01-15"), 90, "add", true)).toMatchObject({
      date: day("2027-05-21"),
      days: 126,
    });
    expect(moveDate(day("2027-01-15"), 10, "add", true)).toMatchObject({
      date: day("2027-01-29"),
      days: 14,
    });
    // From Saturday, January 16: 1 weekday later is Monday, 1 weekday before is Friday.
    expect(moveDate(day("2027-01-16"), 1, "add", true)?.date).toEqual(day("2027-01-18"));
    expect(moveDate(day("2027-01-16"), 1, "subtract", true)?.date).toEqual(day("2027-01-15"));
    expect(moveDate(day("2027-01-18"), 1, "subtract", true)).toMatchObject({
      date: day("2027-01-15"),
      days: 3,
    });
    expect(moveDate(day("2027-01-16"), 0, "add", true)?.date).toEqual(day("2027-01-16"));
  });

  it("reaches both ends of years 1 to 9999 and no further", () => {
    const first = day("0001-01-01");
    const last = day("9999-12-31");
    expect(moveDate(first, MAX_DAYS, "add", false)?.date).toEqual(last);
    expect(moveDate(last, MAX_DAYS, "subtract", false)?.date).toEqual(first);
    expect(moveDate(last, 1, "add", false)).toBeNull();
    expect(moveDate(first, 1, "subtract", false)).toBeNull();
    // December 31, 9999 is a Friday: the next weekday is past the range.
    expect(moveDate(last, 1, "add", true)).toBeNull();
    expect(moveDate(first, MAX_DAYS, "add", true)).toBeNull();
  });
});

describe("evaluate", () => {
  it("words every figure, counted from the date entered", () => {
    expect(view({ start: "2027-01-15" })).toEqual({
      date: "Thursday, April 15, 2027",
      count: "90 days",
      from: "90 days after Friday, January 15, 2027.",
      days: "90 days",
      weeks: "12 weeks and 6 days",
    });
    expect(view({ start: "2027-01-15", days: 90, weekdays: true })).toMatchObject({
      date: "Friday, May 21, 2027",
      from: "90 weekdays after Friday, January 15, 2027.",
      days: "126 days",
      weeks: "18 weeks and 0 days",
    });
    expect(view({ start: "2027-01-15", days: 1, direction: "subtract" })).toMatchObject({
      date: "Thursday, January 14, 2027",
      from: "1 day before Friday, January 15, 2027.",
      weeks: "0 weeks and 1 day",
    });
  });

  it("counts from today when the start date is empty, once today is known", () => {
    expect(outcome({}, null)).toEqual({ ok: "pending" });
    // Saturday, December 12, 2026: 19 days to the end of December, 31 in January and 28 in
    // February make 78, so 90 days is March 12, 2027, a Friday.
    expect(view({})).toMatchObject({
      date: "Friday, March 12, 2027",
      from: "90 days after today (Saturday, December 12, 2026).",
    });
    expect(view({ direction: "subtract", days: 30 }).from).toBe(
      "30 days before today (Saturday, December 12, 2026).",
    );
    expect(view({ start: "  " }).date).toBe("Friday, March 12, 2027");
  });

  it("names each field that is not valid", () => {
    const start =
      "Enter a real start date, with a year from 1 to 9999, or leave it empty for today.";
    const days = "Enter a whole number of days from 0 to 3,652,058.";
    expect(errors({ start: "2027-02-29" })).toEqual({ start });
    expect(errors({ start: "0000-01-01", days: null })).toEqual({ start, days });
    for (const value of [-1, 1.5, MAX_DAYS + 1, Number.NaN]) {
      expect(errors({ days: value })).toEqual({ days });
    }
    // Invalid fields are reported before today is known.
    expect(outcome({ days: null }, null).ok).toBe(false);
  });

  it("says when the date would fall outside years 1 to 9999", () => {
    expect(errors({ start: "9999-12-01", days: 31 })).toEqual({
      days: "The date would fall outside the years 1 to 9999. Enter fewer days.",
    });
    expect(outcome({ start: "9999-12-01", days: 30 }).ok).toBe(true);
    expect(errors({ start: "0001-01-10", days: 10, direction: "subtract" })).toHaveProperty("days");
  });
});

describe("months against days", () => {
  it("makes three calendar months 89 to 92 days, whatever the start date", () => {
    // Every start date in a 400-year cycle, the whole pattern of month lengths and leap years.
    const lengths = new Set<number>();
    const first = 10_957; // 2000-01-01
    for (let epochDay = first; epochDay < first + 146_097; epochDay++) {
      const from = fromEpochDay(epochDay);
      lengths.add(daysBetween(from, addMonths(from, 3)));
    }
    expect([...lengths].sort()).toEqual([89, 90, 91, 92]);
  });
});

describe("share link", () => {
  it("round-trips the draft", () => {
    const draft = {
      start: "2027-03-01",
      direction: "subtract" as const,
      days: 45,
      weekdays: true,
    };
    expect(readFragment(codec.encode(draft))).toEqual({ draft, invalid: false });
    // Today and the defaults leave the link empty.
    expect(codec.encode(codec.defaults)).toBe("");
  });

  it("replaces values that are not allowed and flags the link", () => {
    expect(readFragment("#v=1&s=2027-02-30&d=add&n=30")).toEqual({
      draft: { ...defaultDraft(), days: 30 },
      invalid: true,
    });
    expect(readFragment("#v=1&d=back")).toEqual({ draft: defaultDraft(), invalid: true });
    expect(readFragment("#v=1&w=yes")).toEqual({ draft: defaultDraft(), invalid: true });
    expect(readFragment(`#v=1&n=${MAX_DAYS + 5}`)).toEqual({
      draft: { ...defaultDraft(), days: MAX_DAYS },
      invalid: true,
    });
    expect(readFragment("#v=1&n=-3").draft.days).toBe(0);
    expect(readFragment("#v=1&n=2.4")).toEqual({
      draft: { ...defaultDraft(), days: 2 },
      invalid: true,
    });
    // Longer than a date: the codec itself rejects it.
    expect(readFragment(`#v=1&s=${"9".repeat(11)}`).invalid).toBe(true);
  });
});

describe("example", () => {
  it("computes the page's figures from the fixed start date", () => {
    const out = example.compute({
      start: "2027-01-15",
      days: 90,
      backDays: 30,
      shortWeekdays: 10,
      months: 3,
      monthsStart: "2027-06-15",
    }) as Record<string, Record<string, unknown>>;
    expect(out["main"]).toEqual({
      start: "January 15, 2027",
      startDay: "Friday, January 15, 2027",
      date: "Thursday, April 15, 2027",
      count: "90 days",
      days: "90 days",
      weeks: "12 weeks and 6 days",
    });
    expect(out["business"]).toMatchObject({
      date: "Friday, May 21, 2027",
      count: "90 weekdays",
      days: "126 days",
      weeks: "18 weeks and 0 days",
    });
    expect(out["back"]).toMatchObject({ date: "Wednesday, December 16, 2026", count: "30 days" });
    expect(out["short"]).toMatchObject({
      date: "Friday, January 29, 2027",
      count: "10 weekdays",
      days: "14 days",
    });
    expect(out["monthsA"]).toEqual({
      start: "January 15, 2027",
      end: "April 15, 2027",
      days: "90 days",
    });
    expect(out["monthsB"]).toEqual({
      start: "June 15, 2027",
      end: "September 15, 2027",
      days: "92 days",
    });
  });

  it("rejects inputs that are not a date or a whole number", () => {
    const inputs = { start: "2027-01-15", days: 90, backDays: 30, shortWeekdays: 10, months: 3 };
    expect(() => example.compute({ ...inputs, monthsStart: "2027-06-31" })).toThrow(/monthsStart/);
    expect(() => example.compute({ ...inputs, monthsStart: "2027-06-15", days: 1.5 })).toThrow(
      /days/,
    );
  });
});
