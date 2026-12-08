// Time card: the hours worked in one week from each day's clock-in and clock-out times less its
// unpaid break, split into regular and overtime hours at a weekly threshold, and, with an hourly
// rate, the gross pay. Pure: no DOM, no I/O.
//
// - Times are minutes after midnight, 0 to 1439. An end earlier than the start is the next day (a
//   night shift); an end equal to the start is an error, since it could mean no time or a full day.
// - Rounding (optional) moves each clock time to the nearest multiple of 5, 6 or 15 minutes, an
//   exact half (3 minutes at 6) going up, before the day's span is taken. A start rounded up to
//   midnight counts as the end of that day: 23:58 to 00:10 at 5 minutes is 23:58 → 24:00 and
//   00:10 → 00:10 on the next day, so 10 minutes.
// - Day time = span − break, in whole minutes; the break must be shorter than the span.
// - Week: regular minutes = min(total, threshold), overtime minutes = the rest. The threshold is in
//   hours with up to 2 decimals, turned into whole minutes (it is a multiple of 0.6 minutes, so the
//   rounding is half up on the exact value).
// - Pay: amounts in the currency's minor units (BigInt). Regular pay = rate × regular minutes / 60
//   and overtime pay = rate × multiplier × overtime minutes / 60, each rounded half up to the minor
//   unit on its exact value; the total is their sum, so the lines always add up.

import { fromMinor, isCurrencyCode, minorDigits, toMinor } from "../finance/currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "../finance/rules";

export const DAYS = 7;
const DAY_MINUTES = 1440;
/** Clock-time rounding steps, in minutes; 0 is none. */
export const ROUNDING_STEPS = [0, 5, 6, 15] as const;
export type RoundingStep = (typeof ROUNDING_STEPS)[number];

/** Unpaid break per day, whole minutes. */
export const BREAK_RULE: NumberRule = { min: 0, max: 720, decimals: 0 };
/** Weekly overtime threshold, hours. */
export const THRESHOLD_RULE: NumberRule = { min: 0, max: 168, decimals: 2 };
/** Overtime rate as a multiple of the hourly rate. */
export const MULTIPLIER_RULE: NumberRule = { min: 1, max: 3, decimals: 2 };
/** The largest hourly rate, in major units. */
export const MAX_RATE = 1_000_000;

export interface DayInput {
  /** Minutes after midnight, or null for a day off (both null). */
  readonly start: number | null;
  readonly end: number | null;
  /** Unpaid break, whole minutes. */
  readonly breakMinutes: number;
}

export interface TimeCardInput {
  readonly days: readonly DayInput[];
  readonly rounding: RoundingStep;
  /** Overtime after this many hours in the week. */
  readonly threshold: number;
  /** Overtime rate = multiplier × hourly rate. */
  readonly multiplier: number;
  /** Hourly rate in major units of `currency`, or null to leave pay out. */
  readonly rate: number | null;
  readonly currency: string;
}

/**
 * `pair`: one time given without the other. `same`: the end equals the start. `break`: the break is
 * as long as the time worked or longer. The others as in ../finance/rules.ts.
 */
type TimeCardIssueCode = FinanceIssue["code"] | "pair" | "same" | "break";

export interface TimeCardIssue {
  /** `start.0`, `end.0`, `break.0` (day index), `threshold`, `multiplier`, `rate`, `currency`. */
  readonly key: string;
  readonly code: TimeCardIssueCode;
}

interface DayResult {
  /** Worked minutes; 0 on a day off. */
  readonly minutes: number;
  /** False on a day off (no times given). */
  readonly worked: boolean;
}

interface TimeCardPay {
  readonly regular: number;
  readonly overtime: number;
  readonly total: number;
  /** The overtime hourly rate, rate × multiplier, rounded half up to the minor unit. */
  readonly overtimeRate: number;
}

export interface TimeCardResult {
  readonly days: readonly DayResult[];
  readonly totalMinutes: number;
  readonly regularMinutes: number;
  readonly overtimeMinutes: number;
  /** Null without an hourly rate. */
  readonly pay: TimeCardPay | null;
}

/** `n / d` rounded half up, for n ≥ 0 and d > 0. */
function divideHalfUp(n: bigint, d: bigint): bigint {
  const quotient = n / d;
  return 2n * (n % d) >= d ? quotient + 1n : quotient;
}

/** "HH:MM" (24-hour) as minutes after midnight, or null when it is not such a time. */
export function parseClock(text: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes after midnight as "HH:MM". */
export function formatClock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** A clock time moved to the nearest multiple of `step` (0: unchanged); half up. Up to 1440. */
export function roundClock(minutes: number, step: RoundingStep): number {
  if (step === 0) return minutes;
  return Number(divideHalfUp(BigInt(minutes), BigInt(step))) * step;
}

/** The span of one shift, minutes, after rounding; the end is the next day when before the start. */
function span(start: number, end: number, step: RoundingStep): number {
  const from = roundClock(start, step);
  const to = roundClock(end, step) + (end < start ? DAY_MINUTES : 0);
  return to - from;
}

/** The hourly rate's rule in `currency`: 0 up to MAX_RATE, at most the currency's minor digits. */
export function rateRule(currency: string): NumberRule {
  return {
    min: 0,
    max: MAX_RATE,
    ...(isCurrencyCode(currency) ? { decimals: minorDigits(currency) } : {}),
  };
}

const isMinute = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 0 && value < DAY_MINUTES;

/** Every rule the input breaks, in input order; empty when the input is valid. */
export function validateTimeCard(input: TimeCardInput): TimeCardIssue[] {
  const issues: TimeCardIssue[] = [];
  if (input.days.length !== DAYS) return [{ key: "days", code: "range" }];
  if (!(ROUNDING_STEPS as readonly number[]).includes(input.rounding)) {
    issues.push({ key: "rounding", code: "choice" });
  }
  input.days.forEach((day, index) => {
    const breakCode = numberIssue(day.breakMinutes, BREAK_RULE);
    if (day.start === null && day.end === null) {
      if (breakCode) issues.push({ key: `break.${index}`, code: breakCode });
      return;
    }
    if (day.start === null || day.end === null) {
      issues.push({ key: `${day.start === null ? "start" : "end"}.${index}`, code: "pair" });
      return;
    }
    if (!isMinute(day.start)) issues.push({ key: `start.${index}`, code: "range" });
    if (!isMinute(day.end)) issues.push({ key: `end.${index}`, code: "range" });
    if (!isMinute(day.start) || !isMinute(day.end)) return;
    if (day.end === day.start) {
      issues.push({ key: `end.${index}`, code: "same" });
      return;
    }
    if (breakCode) issues.push({ key: `break.${index}`, code: breakCode });
    // A break must be shorter than the span; without one, a shift that rounding makes 0 minutes
    // is just 0 minutes.
    else if (day.breakMinutes > 0 && day.breakMinutes >= span(day.start, day.end, input.rounding)) {
      issues.push({ key: `break.${index}`, code: "break" });
    }
  });
  const threshold = numberIssue(input.threshold, THRESHOLD_RULE);
  if (threshold) issues.push({ key: "threshold", code: threshold });
  const multiplier = numberIssue(input.multiplier, MULTIPLIER_RULE);
  if (multiplier) issues.push({ key: "multiplier", code: multiplier });
  if (!isCurrencyCode(input.currency)) issues.push({ key: "currency", code: "choice" });
  else if (input.rate !== null) {
    const rate = numberIssue(input.rate, rateRule(input.currency));
    if (rate) issues.push({ key: "rate", code: rate });
  }
  return issues;
}

/** The week's hours and pay. Throws on invalid input. */
export function calculateTimeCard(input: TimeCardInput): TimeCardResult {
  const issues = validateTimeCard(input);
  if (issues.length > 0) throw inputError("Time card", issues as readonly FinanceIssue[]);
  const days = input.days.map((day): DayResult => {
    if (day.start === null || day.end === null) return { minutes: 0, worked: false };
    return { minutes: span(day.start, day.end, input.rounding) - day.breakMinutes, worked: true };
  });
  const totalMinutes = days.reduce((sum, day) => sum + day.minutes, 0);
  // Threshold hours × 60 is a multiple of 0.6: hundredths of an hour × 60 / 100, half up.
  const thresholdMinutes = Number(
    divideHalfUp(BigInt(Math.round(input.threshold * 100)) * 60n, 100n),
  );
  const regularMinutes = Math.min(totalMinutes, thresholdMinutes);
  const overtimeMinutes = totalMinutes - regularMinutes;
  if (input.rate === null) {
    return { days, totalMinutes, regularMinutes, overtimeMinutes, pay: null };
  }
  const { currency } = input;
  const rate = BigInt(toMinor(input.rate, currency));
  const multiplier = BigInt(Math.round(input.multiplier * 100));
  const regular = divideHalfUp(rate * BigInt(regularMinutes), 60n);
  const overtime = divideHalfUp(rate * multiplier * BigInt(overtimeMinutes), 6000n);
  const money = (minor: bigint) => fromMinor(Number(minor), currency);
  return {
    days,
    totalMinutes,
    regularMinutes,
    overtimeMinutes,
    pay: {
      regular: money(regular),
      overtime: money(overtime),
      total: money(regular + overtime),
      overtimeRate: money(divideHalfUp(rate * multiplier, 100n)),
    },
  };
}

/** Minutes as decimal hours rounded half up to 2 decimals (8 h 20 min is 8.33). */
export function decimalHours(minutes: number): number {
  return Number(divideHalfUp(BigInt(minutes) * 100n, 60n)) / 100;
}
