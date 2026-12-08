import { describe, expect, it } from "vitest";
import {
  calculateTimeCard,
  type DayInput,
  decimalHours,
  formatClock,
  parseClock,
  roundClock,
  type TimeCardInput,
  validateTimeCard,
} from "./timecard";

// Expected values are worked out by hand in the comments, never by the model.

const OFF: DayInput = { start: null, end: null, breakMinutes: 0 };
const at = (clock: string) => {
  const minutes = parseClock(clock);
  if (minutes === null) throw new Error(clock);
  return minutes;
};
const day = (start: string, end: string, breakMinutes = 0): DayInput => ({
  start: at(start),
  end: at(end),
  breakMinutes,
});
const week = (days: DayInput[], rest: Partial<TimeCardInput> = {}): TimeCardInput => ({
  days: [...days, ...Array<DayInput>(7 - days.length).fill(OFF)],
  rounding: 0,
  threshold: 40,
  multiplier: 1.5,
  rate: null,
  currency: "USD",
  ...rest,
});

describe("clock times", () => {
  it("parses 24-hour HH:MM only", () => {
    expect(parseClock("00:00")).toBe(0);
    expect(parseClock("08:30")).toBe(510);
    expect(parseClock("23:59")).toBe(1439);
    for (const bad of ["24:00", "8:30", "08:60", "08:30:00", "", "ab:cd"])
      expect(parseClock(bad), bad).toBeNull();
    expect(formatClock(510)).toBe("08:30");
    expect(formatClock(0)).toBe("00:00");
  });

  it("rounds to the nearest 5, 6 or 15 minutes, an exact half up", () => {
    // 8:53 to the quarter hour: 8:45 is 8 away, 9:00 is 7 away → 9:00 (540).
    expect(roundClock(at("08:53"), 15)).toBe(540);
    // 8:52 → 8:45 (525): 7 away against 8.
    expect(roundClock(at("08:52"), 15)).toBe(525);
    // 9:07 → 9:00, 9:08 → 9:15.
    expect(roundClock(at("09:07"), 15)).toBe(540);
    expect(roundClock(at("09:08"), 15)).toBe(555);
    // Tenths of an hour: 9:03 is exactly between 9:00 and 9:06 → up to 9:06 (546).
    expect(roundClock(at("09:03"), 6)).toBe(546);
    expect(roundClock(at("09:02"), 6)).toBe(540);
    // 5 minutes: 9:02 → 9:00, 9:03 → 9:05.
    expect(roundClock(at("09:02"), 5)).toBe(540);
    expect(roundClock(at("09:03"), 5)).toBe(545);
    // 23:58 → 24:00 (1440); no rounding leaves the time alone.
    expect(roundClock(at("23:58"), 5)).toBe(1440);
    expect(roundClock(at("09:03"), 0)).toBe(543);
  });

  it("gives decimal hours to 2 places, half up", () => {
    // 8 h 20 min = 8.3333… → 8.33; 7 h 45 min = 7.75; 1 min = 0.01666… → 0.02; 0.5 min never occurs.
    expect(decimalHours(500)).toBe(8.33);
    expect(decimalHours(465)).toBe(7.75);
    expect(decimalHours(1)).toBe(0.02);
    expect(decimalHours(0)).toBe(0);
    // 10 min = 0.1666… → 0.17; 3 min = 0.05 exactly.
    expect(decimalHours(10)).toBe(0.17);
    expect(decimalHours(3)).toBe(0.05);
  });
});

describe("calculateTimeCard", () => {
  it("adds a five-day week with breaks and splits off overtime (the worked example)", () => {
    // 08:00–17:00 less 30 min = 8 h 30 min = 510 min a day; 5 days = 2,550 min = 42 h 30 min.
    // Regular 40 h = 2,400 min; overtime 150 min = 2 h 30 min.
    // At $20.00: regular 2,400 × 2,000 c / 60 = 80,000 c = $800.00; overtime rate 1.5 × $20 = $30;
    // overtime pay 150 × 3,000 c / 60 = 7,500 c = $75.00; total $875.00.
    const days = Array.from({ length: 5 }, () => day("08:00", "17:00", 30));
    const result = calculateTimeCard(week(days, { rate: 20 }));
    expect(result.days.map((d) => d.minutes)).toEqual([510, 510, 510, 510, 510, 0, 0]);
    expect(result.days.map((d) => d.worked)).toEqual([true, true, true, true, true, false, false]);
    expect(result.totalMinutes).toBe(2550);
    expect(result.regularMinutes).toBe(2400);
    expect(result.overtimeMinutes).toBe(150);
    expect(result.pay).toEqual({ regular: 800, overtime: 75, total: 875, overtimeRate: 30 });
  });

  it("counts a shift that ends after midnight on the day it starts", () => {
    // 22:00 to 06:30 = 2 h before midnight + 6 h 30 after = 8 h 30 = 510; less 30 = 480.
    expect(calculateTimeCard(week([day("22:00", "06:30", 30)])).days[0]?.minutes).toBe(480);
    // 23:58 to 00:10 rounded to 5 min: 24:00 to 00:10 (+1 day) = 10 min.
    expect(calculateTimeCard(week([day("23:58", "00:10")], { rounding: 5 })).totalMinutes).toBe(10);
  });

  it("rounds each clock time before taking the span", () => {
    // 08:53–17:07 at 15 min: 09:00–17:00 = 480. Unrounded: 8 h 14 min = 494.
    expect(calculateTimeCard(week([day("08:53", "17:07")], { rounding: 15 })).totalMinutes).toBe(
      480,
    );
    expect(calculateTimeCard(week([day("08:53", "17:07")])).totalMinutes).toBe(494);
    // 08:57–17:03 at 6 min: 08:57 → 09:00 (3 from 08:54 and from 09:00: halfway, up) and
    // 17:03 → 17:06 (halfway, up). 09:00–17:06 = 486.
    expect(calculateTimeCard(week([day("08:57", "17:03")], { rounding: 6 })).totalMinutes).toBe(
      486,
    );
    // A one-minute shift that rounds to 0 minutes is 0 hours, not an error.
    expect(calculateTimeCard(week([day("10:01", "10:02")], { rounding: 15 })).totalMinutes).toBe(0);
  });

  it("puts every minute over a fractional threshold into overtime", () => {
    // Threshold 37.5 h = 2,250 min; 5 × 510 = 2,550 → overtime 300 min.
    const days = Array.from({ length: 5 }, () => day("08:00", "17:00", 30));
    const result = calculateTimeCard(week(days, { threshold: 37.5 }));
    expect(result.regularMinutes).toBe(2250);
    expect(result.overtimeMinutes).toBe(300);
    // Threshold 0.01 h = 0.6 min → 1 min (half up): 1 regular minute.
    expect(calculateTimeCard(week(days, { threshold: 0.01 })).regularMinutes).toBe(1);
    // Threshold 168: no overtime.
    expect(calculateTimeCard(week(days, { threshold: 168 })).overtimeMinutes).toBe(0);
  });

  it("rounds each pay line half up to the minor unit and adds them exactly", () => {
    // 7 h 20 min = 440 min at $15.55 with overtime after 7 h (420 min), double time:
    // regular 420 × 1,555 / 60 = 10,885 c = $108.85; overtime rate $31.10;
    // overtime 20 × 1,555 × 200 / 6,000 = 1,036.666… c → 1,037 c = $10.37; total $119.22.
    const result = calculateTimeCard(
      week([day("09:00", "16:20")], { rate: 15.55, threshold: 7, multiplier: 2 }),
    );
    expect(result.pay).toEqual({
      regular: 108.85,
      overtime: 10.37,
      total: 119.22,
      overtimeRate: 31.1,
    });
    // 1 min at $0.01: 1 / 60 c = 0.0166… → 0 c. 30 min at $0.01: 0.5 c → 1 c (half up).
    expect(calculateTimeCard(week([day("09:00", "09:01")], { rate: 0.01 })).pay?.regular).toBe(0);
    expect(calculateTimeCard(week([day("09:00", "09:30")], { rate: 0.01 })).pay?.regular).toBe(
      0.01,
    );
  });

  it("pays in currencies without a minor unit and with three decimals", () => {
    // ¥1,200 an hour for 7 h 50 min = 470 min: 470 × 1,200 / 60 = ¥9,400.
    expect(
      calculateTimeCard(week([day("09:00", "16:50")], { rate: 1200, currency: "JPY" })).pay?.total,
    ).toBe(9400);
    // KWD 2.125 an hour for 1 h 10 min = 70 min: 70 × 2,125 fils / 60 = 2,479.166… → 2,479 fils.
    expect(
      calculateTimeCard(week([day("09:00", "10:10")], { rate: 2.125, currency: "KWD" })).pay?.total,
    ).toBe(2.479);
  });

  it("handles a full week of long night shifts at the largest rate", () => {
    // 7 × (20:00–19:59 next day = 1,439 min) = 10,073 min; threshold 40 h → overtime 7,673 min.
    // Regular 2,400 × 100,000,000 c / 60 = 4,000,000,000 c = $40,000,000.00.
    // Overtime 7,673 × 100,000,000 × 300 / 6,000 = 38,365,000,000 c = $383,650,000.00 (multiplier 3).
    const days = Array.from({ length: 7 }, () => day("20:00", "19:59"));
    const result = calculateTimeCard(week(days, { rate: 1_000_000, multiplier: 3 }));
    expect(result.totalMinutes).toBe(10073);
    expect(result.pay).toEqual({
      regular: 40_000_000,
      overtime: 383_650_000,
      total: 423_650_000,
      overtimeRate: 3_000_000,
    });
  });

  it("returns no pay without a rate, and zero hours for an empty week", () => {
    const result = calculateTimeCard(week([]));
    expect(result).toEqual({
      days: Array(7).fill({ minutes: 0, worked: false }),
      totalMinutes: 0,
      regularMinutes: 0,
      overtimeMinutes: 0,
      pay: null,
    });
  });
});

describe("validateTimeCard", () => {
  it("accepts the worked example", () => {
    expect(validateTimeCard(week([day("08:00", "17:00", 30)], { rate: 20 }))).toEqual([]);
  });

  it("reports a time given without the other, an end equal to the start and a long break", () => {
    const issues = validateTimeCard(
      week([
        { start: at("09:00"), end: null, breakMinutes: 0 },
        { start: null, end: at("17:00"), breakMinutes: 0 },
        day("09:00", "09:00"),
        day("09:00", "10:00", 60),
        day("09:00", "10:00", 59),
      ]),
    );
    expect(issues).toEqual([
      { key: "end.0", code: "pair" },
      { key: "start.1", code: "pair" },
      { key: "end.2", code: "same" },
      { key: "break.3", code: "break" },
    ]);
  });

  it("checks the break after rounding", () => {
    // 09:07–09:38 at 15 min: 09:00–09:45 = 45 min, so a 40-minute break fits; unrounded (31 min)
    // it does not.
    expect(validateTimeCard(week([day("09:07", "09:38", 40)], { rounding: 15 }))).toEqual([]);
    expect(validateTimeCard(week([day("09:07", "09:38", 40)]))).toEqual([
      { key: "break.0", code: "break" },
    ]);
  });

  it("reports out-of-range and fractional numbers, unknown choices and bad times", () => {
    const issues = validateTimeCard({
      ...week([
        { start: 1440, end: -1, breakMinutes: 0 },
        { ...OFF, breakMinutes: 1.5 },
      ]),
      rounding: 10 as 0,
      threshold: 168.5,
      multiplier: 0.5,
      rate: 1.234,
    });
    expect(issues).toEqual([
      { key: "rounding", code: "choice" },
      { key: "start.0", code: "range" },
      { key: "end.0", code: "range" },
      { key: "break.1", code: "decimals" },
      { key: "threshold", code: "range" },
      { key: "multiplier", code: "range" },
      { key: "rate", code: "decimals" },
    ]);
    expect(validateTimeCard(week([], { currency: "XXX", rate: 1 }))).toEqual([
      { key: "currency", code: "choice" },
    ]);
    expect(validateTimeCard(week([], { rate: 1.5, currency: "JPY" }))).toEqual([
      { key: "rate", code: "decimals" },
    ]);
    expect(validateTimeCard(week([], { multiplier: 1.555 }))).toEqual([
      { key: "multiplier", code: "decimals" },
    ]);
    expect(validateTimeCard(week([], { rate: Number.NaN }))).toEqual([
      { key: "rate", code: "number" },
    ]);
  });

  it("throws on invalid input", () => {
    expect(() => calculateTimeCard(week([day("09:00", "09:00")]))).toThrow(RangeError);
  });
});
