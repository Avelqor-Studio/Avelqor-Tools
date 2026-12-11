import { CURRENCY_CODES } from "../../lib/finance/currency";
import {
  calculateTimeCard,
  DAYS,
  type DayInput,
  decimalHours,
  parseClock,
  type TimeCardResult,
} from "../../lib/time/timecard";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The time card page's worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. `result.*` is the week of `workdays` days from
// `start` to `end` with a `breakMinutes` unpaid break; `result.night.*` one shift from
// `nightStart` to `nightEnd` (past midnight) with the same break; `result.rounded.*` one day from
// `earlyStart` to `lateEnd` rounded to the quarter hour, and `result.exact.*` the same unrounded.

const KEYS = [
  "start",
  "end",
  "breakMinutes",
  "workdays",
  "rate",
  "threshold",
  "multiplier",
  "currency",
  "nightStart",
  "nightEnd",
  "earlyStart",
  "lateEnd",
] as const;

const OFF: DayInput = { start: null, end: null, breakMinutes: 0 };

// Written in the example's own `currency` input; USD stands in here.
const money: Intl.NumberFormatOptions = { style: "currency", currency: "USD" };
const hours: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/** "8 h 30 min" or "8 h", as the calculator writes it in English. */
const hm = (minutes: number) =>
  minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

/** The hour figures of a result, as text and decimal hours. */
function figures(result: TimeCardResult) {
  return {
    total: hm(result.totalMinutes),
    totalDecimal: decimalHours(result.totalMinutes),
    regular: hm(result.regularMinutes),
    regularDecimal: decimalHours(result.regularMinutes),
    overtime: hm(result.overtimeMinutes),
    overtimeDecimal: decimalHours(result.overtimeMinutes),
    day: hm(result.days[0]?.minutes ?? 0),
    dayDecimal: decimalHours(result.days[0]?.minutes ?? 0),
  };
}

export const timeCardExample: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "time card calculator", CURRENCY_CODES);
    const clock = (key: (typeof KEYS)[number]) => {
      const minutes = parseClock(read.text(key));
      if (minutes === null) throw new Error(`time card calculator: example.${key} is not HH:MM`);
      return minutes;
    };
    const breakMinutes = read.number("breakMinutes");
    const workdays = read.number("workdays");
    const base = {
      rounding: 0 as const,
      threshold: read.number("threshold"),
      multiplier: read.number("multiplier"),
      currency: read.currency(),
    };
    const oneDay = (start: number, end: number, rounding: 0 | 15, rest = breakMinutes) =>
      calculateTimeCard({
        ...base,
        rounding,
        rate: null,
        days: [{ start, end, breakMinutes: rest }, ...Array<DayInput>(DAYS - 1).fill(OFF)],
      });
    const week = calculateTimeCard({
      ...base,
      rate: read.number("rate"),
      days: Array.from({ length: DAYS }, (_, day) =>
        day < workdays ? { start: clock("start"), end: clock("end"), breakMinutes } : OFF,
      ),
    });
    if (week.pay === null || week.overtimeMinutes === 0)
      throw new Error("time card calculator: the example needs a rate and some overtime");
    return {
      ...figures(week),
      regularPay: week.pay.regular,
      overtimePay: week.pay.overtime,
      totalPay: week.pay.total,
      overtimeRate: week.pay.overtimeRate,
      night: figures(oneDay(clock("nightStart"), clock("nightEnd"), 0)),
      rounded: figures(oneDay(clock("earlyStart"), clock("lateEnd"), 15, 0)),
      exact: figures(oneDay(clock("earlyStart"), clock("lateEnd"), 0, 0)),
    };
  },
  formats: {
    "example.rate": money,
    "result.regularPay": money,
    "result.overtimePay": money,
    "result.totalPay": money,
    "result.overtimeRate": money,
    ...Object.fromEntries(
      ["result", "result.night", "result.rounded", "result.exact"].flatMap((path) =>
        ["totalDecimal", "regularDecimal", "overtimeDecimal", "dayDecimal"].map((key) => [
          `${path}.${key}`,
          hours,
        ]),
      ),
    ),
  },
};
