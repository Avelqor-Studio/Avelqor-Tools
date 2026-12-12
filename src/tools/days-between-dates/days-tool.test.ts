import { describe, expect, it } from "vitest";
import { parseIsoDate } from "../../lib/time/date";
import {
  codec,
  countDays,
  type DaysDraft,
  defaultDraft,
  evaluate,
  readFragment,
} from "./days-tool";
import { example } from "./example";

const day = (text: string) => {
  const date = parseIsoDate(text);
  if (!date) throw new Error(text);
  return date;
};
const view = (draft: Partial<DaysDraft>) => {
  const outcome = evaluate({ ...defaultDraft(), ...draft }, "en");
  if (outcome.ok !== true) throw new Error("expected a count");
  return outcome.view;
};

describe("countDays", () => {
  it("counts the end date and not the start date", () => {
    // Worked by hand: January 15 (a Friday) to September 30, 2027 is 16 + 28 + 31 + 30 + 31 +
    // 30 + 31 + 31 + 30 = 258 days, 36 weeks and 6 days, 8 months and 15 days; 184 weekdays.
    const count = countDays(day("2027-01-15"), day("2027-09-30"), false);
    expect(count).toMatchObject({ days: 258, weeks: 36, weekDays: 6, weekdays: 184 });
    expect(count.span).toEqual({ years: 0, months: 8, days: 15 });
    expect(countDays(day("2027-01-15"), day("2027-01-15"), false).days).toBe(0);
  });

  it("counts both dates as one day more, the start date's weekday included", () => {
    const both = countDays(day("2027-01-15"), day("2027-09-30"), true);
    expect(both).toMatchObject({ days: 259, weeks: 37, weekDays: 0, weekdays: 185 });
    expect(both.span).toEqual({ years: 0, months: 8, days: 16 });
    // A whole calendar year with both dates counted is 1 year.
    expect(countDays(day("2027-01-01"), day("2027-12-31"), true).span).toEqual({
      years: 1,
      months: 0,
      days: 0,
    });
    // A Saturday start adds a day but no weekday.
    expect(countDays(day("2027-01-16"), day("2027-01-18"), true)).toMatchObject({
      days: 3,
      weekdays: 1,
    });
    // A whole calendar month or year counted with both dates is 1 month or 1 year, whatever
    // the length of the month before.
    for (const [first, last, months] of [
      ["2027-03-01", "2027-03-31", 1],
      ["2027-05-01", "2027-05-31", 1],
      ["2028-03-01", "2028-03-31", 1],
      ["2027-02-01", "2027-02-28", 1],
      ["2027-03-01", "2028-02-29", 12],
    ] as const) {
      const span = countDays(day(first), day(last), true).span;
      expect(span.years * 12 + span.months, `${first} to ${last}`).toBe(months);
      expect(span.days, `${first} to ${last}`).toBe(0);
    }
    // The first and last dates of the range.
    expect(countDays(day("0001-01-01"), day("9999-12-31"), true).days).toBe(3_652_059);
  });

  it("swaps an end date before the start date", () => {
    const count = countDays(day("2027-09-30"), day("2027-01-15"), false);
    expect(count).toMatchObject({ swapped: true, days: 258, from: day("2027-01-15") });
  });

  it("follows month ends and leap years", () => {
    expect(countDays(day("2027-01-31"), day("2027-02-28"), false)).toMatchObject({
      days: 28,
      span: { years: 0, months: 1, days: 0 },
    });
    expect(countDays(day("2027-02-01"), day("2027-03-01"), false).days).toBe(28);
    expect(countDays(day("2028-02-01"), day("2028-03-01"), false).days).toBe(29);
  });
});

describe("evaluate", () => {
  it("words every figure", () => {
    expect(view({})).toEqual({
      days: "258 days",
      range: "From Friday, January 15, 2027 to Thursday, September 30, 2027.",
      weeks: "36 weeks and 6 days",
      span: "0 years, 8 months and 15 days",
      weekdays: "184 weekdays",
      swapped: null,
    });
    expect(view({ end: "2027-01-16" })).toMatchObject({
      days: "1 day",
      weeks: "0 weeks and 1 day",
      weekdays: "0 weekdays",
    });
    expect(view({ end: "2027-01-18", both: true })).toMatchObject({
      days: "4 days",
      range: "From Friday, January 15, 2027 to Monday, January 18, 2027, both dates counted.",
      weekdays: "2 weekdays",
    });
    expect(view({ start: "2027-09-30", end: "2027-01-15" }).swapped).toBe(
      "The end date is before the start date, so the days are counted from January 15, 2027 to September 30, 2027.",
    );
  });

  it("names each date that is empty or not real", () => {
    const outcome = evaluate({ start: "", end: "2027-02-30", both: false }, "en");
    expect(outcome.ok).toBe(false);
    if (outcome.ok !== false) return;
    expect(outcome.errors.get("start")).toBe(
      "Enter a real start date, with a year from 1 to 9999.",
    );
    expect(outcome.errors.get("end")).toBe("Enter a real end date, with a year from 1 to 9999.");
  });
});

describe("share link", () => {
  it("round-trips the draft", () => {
    const draft = { start: "2027-03-01", end: "2026-12-25", both: true };
    expect(readFragment(codec.encode(draft))).toEqual({ draft, invalid: false });
  });

  it("keeps the valid date when only one is not real", () => {
    expect(readFragment("#v=1&s=2027-02-30&e=2026-12-25")).toEqual({
      draft: { start: "2027-01-15", end: "2026-12-25", both: false },
      invalid: true,
    });
    // Longer than a date: the codec itself rejects it.
    expect(readFragment(`#v=1&s=${"9".repeat(11)}`).invalid).toBe(true);
  });

  it("replaces a date that is not real and flags the link", () => {
    expect(readFragment("#v=1&s=2027-02-30&e=2027-13-01")).toEqual({
      draft: defaultDraft(),
      invalid: true,
    });
  });
});

describe("example", () => {
  it("computes the page's figures from the fixed dates", () => {
    const out = example.compute({
      start: "2027-01-15",
      end: "2027-09-30",
      monthEndStart: "2027-01-31",
      monthEndEnd: "2027-02-28",
      commonStart: "2027-02-01",
      commonEnd: "2027-03-01",
      leapStart: "2028-02-01",
      leapEnd: "2028-03-01",
    }) as Record<string, Record<string, unknown>>;
    expect(out["main"]).toEqual({
      start: "January 15, 2027",
      end: "September 30, 2027",
      startDay: "Friday, January 15, 2027",
      endDay: "Thursday, September 30, 2027",
      days: "258 days",
      weeks: "36 weeks and 6 days",
      span: "0 years, 8 months and 15 days",
      weekdays: "184 weekdays",
      both: "259 days",
      bothWeekdays: "185 weekdays",
    });
    expect(out["monthEnd"]?.["span"]).toBe("0 years, 1 month and 0 days");
    expect([out["common"]?.["days"], out["leap"]?.["days"]]).toEqual(["28 days", "29 days"]);
  });
});
