import { describe, expect, it } from "vitest";
import { ageOn } from "./age";
import {
  addDays,
  addMonths,
  addWeekdays,
  type CivilDate,
  compareDates,
  daysInMonth,
  formatIsoDate,
  fromEpochDay,
  isLeapYear,
  isoWeekday,
  parseIsoDate,
  spanBetween,
  toEpochDay,
  weekdaysBetween,
} from "./date";

const d = (text: string): CivilDate => {
  const date = parseIsoDate(text);
  if (!date) throw new Error(`not a date: ${text}`);
  return date;
};
const DAY_MS = 86_400_000;

/** A small seeded generator, so a failure repeats. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe("calendar dates", () => {
  it("applies the Gregorian leap-year rule", () => {
    expect([2000, 2024, 1996, 1600].map(isLeapYear)).toEqual([true, true, true, true]);
    expect([1900, 1800, 1700, 2023, 2100].map(isLeapYear)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect([daysInMonth(2024, 2), daysInMonth(2023, 2), daysInMonth(2023, 4)]).toEqual([
      29, 28, 30,
    ]);
  });

  it("reads only real dates written YYYY-MM-DD, years 1 to 9999", () => {
    expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseIsoDate("0001-01-01")).toEqual({ year: 1, month: 1, day: 1 });
    for (const text of ["2023-02-29", "1900-02-29", "0000-01-01", "2024-13-01", "2024-04-31"]) {
      expect(parseIsoDate(text), text).toBeNull();
    }
    for (const text of ["2024-2-1", "24-02-01", "", "2024/02/01", "10000-01-01"]) {
      expect(parseIsoDate(text), text).toBeNull();
    }
    expect(formatIsoDate({ year: 5, month: 3, day: 7 })).toBe("0005-03-07");
  });

  it("counts days and weekdays as JavaScript's Date does in UTC, years 1 to 9999", () => {
    // Date.UTC reads years 0 to 99 as 1900 to 1999, so the first day is set with setUTCFullYear.
    const yearOne = new Date(0);
    yearOne.setUTCFullYear(1, 0, 1);
    const first = yearOne.getTime() / DAY_MS;
    const last = Date.UTC(9999, 11, 31) / DAY_MS;
    const wrong: number[] = [];
    for (let day = first; day <= last; day += 13) {
      const date = new Date(day * DAY_MS);
      const civil = {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
      };
      const back = fromEpochDay(day);
      const same = back.year === civil.year && back.month === civil.month && back.day === civil.day;
      if (!same || toEpochDay(civil) !== day || isoWeekday(civil) !== (date.getUTCDay() || 7)) {
        wrong.push(day);
      }
    }
    expect(wrong).toEqual([]);
    expect(toEpochDay(d("1970-01-01"))).toBe(0);
    expect(isoWeekday(d("1970-01-01"))).toBe(4); // a Thursday
    expect(fromEpochDay(toEpochDay(d("0001-01-01")))).toEqual(d("0001-01-01"));
  });

  it("adds months, ending on the last day of a shorter month", () => {
    expect(addMonths(d("2024-01-31"), 1)).toEqual(d("2024-02-29"));
    expect(addMonths(d("2024-01-31"), 13)).toEqual(d("2025-02-28"));
    expect(addMonths(d("2024-03-31"), -1)).toEqual(d("2024-02-29"));
    expect(addMonths(d("2024-05-15"), -17)).toEqual(d("2022-12-15"));
    expect(addMonths(d("2000-02-29"), 12)).toEqual(d("2001-02-28"));
    expect(addDays(d("2024-12-31"), 1)).toEqual(d("2025-01-01"));
  });

  it("measures a span by anniversaries, worked by hand", () => {
    const span = (a: string, b: string) => spanBetween(d(a), d(b));
    expect(span("1990-05-15", "2026-12-12")).toEqual({ years: 36, months: 6, days: 27 });
    expect(span("1990-01-31", "2026-02-28")).toEqual({ years: 36, months: 1, days: 0 });
    expect(span("1990-01-31", "2026-03-30")).toEqual({ years: 36, months: 1, days: 30 });
    expect(span("1990-01-31", "2026-03-31")).toEqual({ years: 36, months: 2, days: 0 });
    expect(span("2000-02-29", "2027-02-28")).toEqual({ years: 27, months: 0, days: 0 });
    expect(span("2000-02-29", "2027-03-01")).toEqual({ years: 27, months: 0, days: 1 });
    expect(span("2025-12-31", "2026-01-01")).toEqual({ years: 0, months: 0, days: 1 });
    expect(span("2026-12-12", "2026-12-12")).toEqual({ years: 0, months: 0, days: 0 });
    expect(() => span("2026-12-12", "2026-12-11")).toThrow(RangeError);
  });

  it("gives every span as the most whole months plus the days left", () => {
    const next = random(20261212);
    for (let i = 0; i < 5000; i++) {
      const start = fromEpochDay(Math.floor(next() * 3_000_000) - 700_000);
      const end = addDays(start, Math.floor(next() * 40_000));
      const { years, months, days } = spanBetween(start, end);
      const whole = years * 12 + months;
      expect(months).toBeLessThan(12);
      expect(days).toBeGreaterThanOrEqual(0);
      expect(addDays(addMonths(start, whole), days)).toEqual(end);
      expect(compareDates(addMonths(start, whole + 1), end)).toBeGreaterThan(0);
    }
  });
});

describe("weekdaysBetween", () => {
  it("counts Monday to Friday after the start date, up to and including the end", () => {
    // 2027-01-15 is a Friday. To Monday the 18th: Saturday, Sunday, Monday, so 1 weekday.
    expect(weekdaysBetween(d("2027-01-15"), d("2027-01-18"))).toBe(1);
    expect(weekdaysBetween(d("2027-01-16"), d("2027-01-18"))).toBe(1); // Saturday to Monday
    expect(weekdaysBetween(d("2027-01-15"), d("2027-01-15"))).toBe(0);
    expect(weekdaysBetween(d("2027-01-15"), d("2027-01-22"))).toBe(5); // a whole week
    // 258 days from 2027-01-15 to 2027-09-30: 36 whole weeks (180 weekdays) and 6 days,
    // Saturday 25 September to Thursday 30 September, 4 of them weekdays.
    expect(weekdaysBetween(d("2027-01-15"), d("2027-09-30"))).toBe(184);
    expect(() => weekdaysBetween(d("2027-01-15"), d("2027-01-14"))).toThrow(RangeError);
  });

  it("equals a day-by-day count, from every weekday", () => {
    const next = random(1582);
    for (let i = 0; i < 2000; i++) {
      const start = fromEpochDay(Math.floor(next() * 100_000));
      const days = Math.floor(next() * 400);
      let count = 0;
      for (let day = 1; day <= days; day++) if (isoWeekday(addDays(start, day)) <= 5) count += 1;
      expect(weekdaysBetween(start, addDays(start, days))).toBe(count);
    }
  });
});

describe("addWeekdays", () => {
  it("never counts the start date, and lands on a weekday", () => {
    // 2027-01-15 is a Friday.
    expect(addWeekdays(d("2027-01-15"), 1)).toEqual(d("2027-01-18")); // Monday
    expect(addWeekdays(d("2027-01-16"), 1)).toEqual(d("2027-01-18")); // Saturday to Monday
    expect(addWeekdays(d("2027-01-17"), 1, -1)).toEqual(d("2027-01-15")); // Sunday back to Friday
    expect(addWeekdays(d("2027-01-15"), 5)).toEqual(d("2027-01-22"));
    expect(addWeekdays(d("2027-01-15"), 10)).toEqual(d("2027-01-29"));
    // 90 weekdays: 18 whole weeks, 126 days, to Friday, May 21, 2027.
    expect(addWeekdays(d("2027-01-15"), 90)).toEqual(d("2027-05-21"));
    expect(addWeekdays(d("2027-01-16"), 0)).toEqual(d("2027-01-16"));
  });

  it("equals a day-by-day walk, and weekdaysBetween counts it back", () => {
    const next = random(2027);
    for (let i = 0; i < 2000; i++) {
      const start = fromEpochDay(Math.floor(next() * 100_000) + 1000);
      const count = Math.floor(next() * 60);
      for (const direction of [1, -1] as const) {
        let day = start;
        for (let left = count; left > 0; ) {
          day = addDays(day, direction);
          if (isoWeekday(day) <= 5) left -= 1;
        }
        const got = addWeekdays(start, count, direction);
        expect(got).toEqual(day);
        if (direction === 1) expect(weekdaysBetween(start, got)).toBe(count);
      }
    }
  });
});

describe("ageOn", () => {
  it("gives the age, totals, next birthday and weekday of birth, worked by hand", () => {
    // 15 May 1990 to 12 December 2026: 36 years to 15 May 2026 (13,140 days plus 9 leap days),
    // then 211 days to 12 December. 1 January 1990 was a Monday, so 15 May (day 135) a Tuesday.
    expect(ageOn(d("1990-05-15"), d("2026-12-12"))).toEqual({
      span: { years: 36, months: 6, days: 27 },
      totalMonths: 438,
      totalDays: 13_360,
      totalWeeks: 1908,
      weekDays: 4,
      birthday: false,
      next: { date: d("2027-05-15"), weekday: 6, daysUntil: 154, age: 37 },
      birthWeekday: 2,
    });
  });

  it("falls a 29 February birthday on 28 February in a common year", () => {
    const age = ageOn(d("2000-02-29"), d("2027-02-28"));
    expect(age.birthday).toBe(true);
    expect(age.span).toEqual({ years: 27, months: 0, days: 0 });
    expect(age.next).toMatchObject({ date: d("2028-02-29"), daysUntil: 366, age: 28 });
  });

  it("is 0 on the day of birth, which is not a birthday", () => {
    const age = ageOn(d("2024-03-01"), d("2024-03-01"));
    expect(age).toMatchObject({ totalDays: 0, totalMonths: 0, birthday: false });
    expect(age.next).toMatchObject({ date: d("2025-03-01"), daysUntil: 365, age: 1 });
    expect(() => ageOn(d("2024-03-01"), d("2024-02-29"))).toThrow(RangeError);
  });
});
