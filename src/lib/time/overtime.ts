// Overtime: one workweek's pay from the hours worked and the pay for them, with an overtime premium
// for the hours above a weekly threshold. Pure: no DOM, no I/O.
//
// - Straight-time pay P = hourly rate × hours (rounded half up to the minor unit) + a weekly
//   salary that pays for all the hours worked + other pay that counts toward the regular rate.
//   Each part is optional (0), so hourly, salaried and mixed pay all fit.
// - Regular rate = P ÷ hours worked. Overtime hours = hours above the threshold.
// - Overtime premium = (multiplier − 1) × regular rate × overtime hours, on the exact P ÷ hours,
//   rounded half up once. Total pay = P + premium, so the lines always add up.
// - Hours, threshold and multiplier have at most 2 decimals and are handled as whole hundredths;
//   money is in the currency's minor units (BigInt), so no float product is ever rounded twice.

import { fromMinor, isCurrencyCode, minorDigits, toMinor } from "../finance/currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "../finance/rules";
import { MULTIPLIER_RULE, rateRule, THRESHOLD_RULE } from "./timecard";

/** Hours worked in the week: at least one hundredth, at most the 168 hours of a week. */
export const HOURS_RULE: NumberRule = { min: 0.01, max: 168, decimals: 2 };
export const MAX_SALARY = 100_000_000;

export interface OvertimeInput {
  /** Hourly rate in major units; 0 when not paid by the hour. */
  readonly rate: number;
  /** Weekly salary in major units, the straight-time pay for all the hours; 0 when none. */
  readonly salary: number;
  /** Other pay this week that counts toward the regular rate, in major units. */
  readonly otherPay: number;
  readonly hours: number;
  /** Overtime after this many hours in the week. */
  readonly threshold: number;
  /** Overtime rate = multiplier × regular rate. */
  readonly multiplier: number;
  readonly currency: string;
}

export interface OvertimeIssue {
  /** `rate`, `salary`, `otherPay`, `hours`, `threshold`, `multiplier`, `currency`. */
  readonly key: string;
  readonly code: FinanceIssue["code"];
}

export interface OvertimeResult {
  /** Hours up to the threshold and above it, in the input's 2 decimals. */
  readonly regularHours: number;
  readonly overtimeHours: number;
  /** Straight-time pay for all the hours, other pay included. */
  readonly straightTime: number;
  readonly premium: number;
  readonly total: number;
  /** Straight-time pay ÷ hours, rounded half up to the minor unit. */
  readonly regularRate: number;
  /** Multiplier × regular rate on the exact value, rounded half up to the minor unit. */
  readonly overtimeRate: number;
}

/** `n / d` rounded half up, for n ≥ 0 and d > 0. */
function divideHalfUp(n: bigint, d: bigint): bigint {
  const quotient = n / d;
  return 2n * (n % d) >= d ? quotient + 1n : quotient;
}

/** A salary or other pay in `currency`: 0 to MAX_SALARY, at most its minor digits. */
export function salaryRule(currency: string): NumberRule {
  return {
    min: 0,
    max: MAX_SALARY,
    ...(isCurrencyCode(currency) ? { decimals: minorDigits(currency) } : {}),
  };
}

/** Every rule the input breaks, in input order; empty when the input is valid. */
export function validateOvertime(input: OvertimeInput): OvertimeIssue[] {
  const issues: OvertimeIssue[] = [];
  const check = (key: string, value: number, rule: NumberRule) => {
    const code = numberIssue(value, rule);
    if (code) issues.push({ key, code });
  };
  const currency = isCurrencyCode(input.currency);
  if (currency) {
    check("rate", input.rate, rateRule(input.currency));
    check("salary", input.salary, salaryRule(input.currency));
    check("otherPay", input.otherPay, salaryRule(input.currency));
  }
  check("hours", input.hours, HOURS_RULE);
  check("threshold", input.threshold, THRESHOLD_RULE);
  check("multiplier", input.multiplier, MULTIPLIER_RULE);
  if (!currency) issues.push({ key: "currency", code: "choice" });
  return issues;
}

const hundredths = (value: number) => BigInt(Math.round(value * 100));

/** The week's pay. Throws on invalid input. */
export function calculateOvertime(input: OvertimeInput): OvertimeResult {
  const issues = validateOvertime(input);
  if (issues.length > 0) throw inputError("Overtime", issues);
  const { currency } = input;
  const hours = hundredths(input.hours);
  const threshold = hundredths(input.threshold);
  const overtime = hours > threshold ? hours - threshold : 0n;
  const hourly = divideHalfUp(BigInt(toMinor(input.rate, currency)) * hours, 100n);
  const straightTime =
    hourly + BigInt(toMinor(input.salary, currency)) + BigInt(toMinor(input.otherPay, currency));
  const extra = hundredths(input.multiplier) - 100n;
  // (multiplier − 1) × (P ÷ hours) × overtime, with multiplier, hours and overtime in hundredths.
  const premium = divideHalfUp(extra * straightTime * overtime, 100n * hours);
  const money = (minor: bigint) => fromMinor(Number(minor), currency);
  return {
    regularHours: Number(hours - overtime) / 100,
    overtimeHours: Number(overtime) / 100,
    straightTime: money(straightTime),
    premium: money(premium),
    total: money(straightTime + premium),
    // P ÷ (hours ÷ 100), and multiplier ÷ 100 × that.
    regularRate: money(divideHalfUp(straightTime * 100n, hours)),
    overtimeRate: money(divideHalfUp(hundredths(input.multiplier) * straightTime, hours)),
  };
}
