// Return on investment: what an investment returned, in total and per year,
// from the amount put in, the amount that came back (what it is worth now or was sold for) and,
// optionally, how long it was held. Pure: no DOM, no I/O.
//
// - Gain = returned − invested, exact in minor units; negative for a loss.
// - ROI = gain / invested, in percent, rounded half up (away from zero) to PERCENT_DECIMALS on the
//   exact quotient (BigInt). Returned 0 gives −100 %.
// - Annualized ROI = (returned / invested)^(12 / months) − 1, in percent, rounded half up to
//   PERCENT_DECIMALS. Only for MIN_ANNUAL_MONTHS or more, as on the inflation page: a shorter span
//   annualized assumes the same return repeats all year, which can magnify a one-off result
//   either way.
// - An amount invested of 0 has no ROI: a `zero` issue on it, never NaN or Infinity.
// - The ROI is a number only while its hundredths are exact: beyond Number.MAX_SAFE_INTEGER
//   (only a 3-decimal currency with a tiny amount invested gets there) it is a `total` issue on
//   the amount invested, never a rounded figure.

import { fromMinor, isCurrencyCode, minorDigits, toMinor } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** The largest amount, in major units, as on the other finance pages. */
export const MAX_AMOUNT = 1_000_000_000;
/** Decimals of the ROI and the annualized ROI, in percent. */
const PERCENT_DECIMALS = 2;
/** The shortest holding period, in months, with an annualized ROI. */
const MIN_ANNUAL_MONTHS = 12;

/** Whole years and whole months of the holding period. */
export const LENGTH_RULES = {
  years: { min: 0, max: 100, decimals: 0 },
  months: { min: 0, max: 11, decimals: 0 },
} as const satisfies Readonly<Record<string, NumberRule>>;

export interface RoiInput {
  /** What was put in, in major units of `currency`. */
  readonly invested: number;
  /** What came back: what it is worth now or what it was sold for. */
  readonly returned: number;
  /** Holding period; 0 years and 0 months when it is not given. */
  readonly years: number;
  readonly months: number;
  readonly currency: string;
}

export type RoiIssue = FinanceIssue<keyof RoiInput>;

export interface RoiResult {
  /** Returned − invested, major units; negative for a loss. */
  readonly gain: number;
  /** Percent, PERCENT_DECIMALS. */
  readonly roi: number;
  /** Percent, PERCENT_DECIMALS; null for holding periods under MIN_ANNUAL_MONTHS. */
  readonly annual: number | null;
  /** The holding period in months; 0 when none was given. */
  readonly months: number;
}

/** An amount's rule in `currency`: 0 up to MAX_AMOUNT, at most the currency's minor digits. */
export function amountRule(currency: string): NumberRule {
  return {
    min: 0,
    max: MAX_AMOUNT,
    ...(isCurrencyCode(currency) ? { decimals: minorDigits(currency) } : {}),
  };
}

const SCALE = 10n ** BigInt(PERCENT_DECIMALS);
const MAX_EXACT = BigInt(Number.MAX_SAFE_INTEGER);

/** `n / d` rounded half away from zero, for `d` > 0. */
function divideHalfUp(n: bigint, d: bigint): bigint {
  const size = n < 0n ? -n : n;
  const quotient = size / d;
  const rounded = 2n * (size % d) >= d ? quotient + 1n : quotient;
  return n < 0n ? -rounded : rounded;
}

/**
 * `value` rounded half away from zero to `decimals`, without a negative zero. It rounds the
 * shortest decimal that reads back as `value` (String), not `value × 10^decimals`, which can move
 * a tie: 1.005 is stored as 1.00499999…, so Math.round(1.005 * 100) gives 1.00 instead of 1.01.
 */
export function roundHalfUp(value: number, decimals: number): number {
  const size = Math.abs(value);
  // Below 10^-6 String() switches to an exponent; such a value rounds to 0 at these decimals.
  if (size < 1e-6 || !Number.isFinite(value)) return 0;
  const [whole = "0", fraction = ""] = String(size).split(".");
  const kept = BigInt(whole + fraction.slice(0, decimals).padEnd(decimals, "0"));
  const digits = (fraction[decimals] ?? "0") >= "5" ? kept + 1n : kept;
  const rounded = (Math.sign(value) * Number(digits)) / 10 ** decimals;
  return rounded === 0 ? 0 : rounded;
}

/** ROI in hundredths of a percent; assumes valid amounts and an amount invested above 0. */
function roiHundredths(input: RoiInput): bigint {
  const invested = BigInt(toMinor(input.invested, input.currency));
  const returned = BigInt(toMinor(input.returned, input.currency));
  return divideHalfUp((returned - invested) * 100n * SCALE, invested);
}

/** Every rule the input breaks, in input order; empty when the input is valid. */
export function validateRoi(input: RoiInput): RoiIssue[] {
  if (!isCurrencyCode(input.currency)) return [{ key: "currency", code: "choice" }];
  const rule = amountRule(input.currency);
  const issues: RoiIssue[] = [];
  for (const key of ["invested", "returned"] as const) {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
    else if (key === "invested" && input.invested === 0) issues.push({ key, code: "zero" });
  }
  for (const key of ["years", "months"] as const) {
    const code = numberIssue(input[key], LENGTH_RULES[key]);
    if (code) issues.push({ key, code });
  }
  if (issues.length > 0) return issues;

  const roi = roiHundredths(input);
  if ((roi < 0n ? -roi : roi) > MAX_EXACT) issues.push({ key: "invested", code: "total" });
  return issues;
}

/** Gain, ROI and, for 12 months or more, the annualized ROI. Throws on invalid input. */
export function calculateRoi(input: RoiInput): RoiResult {
  const issues = validateRoi(input);
  if (issues.length > 0) throw inputError("ROI", issues);
  const { currency } = input;
  const gain = toMinor(input.returned, currency) - toMinor(input.invested, currency);
  const months = input.years * 12 + input.months;
  const annual =
    months >= MIN_ANNUAL_MONTHS
      ? roundHalfUp(
          ((input.returned / input.invested) ** (12 / months) - 1) * 100,
          PERCENT_DECIMALS,
        )
      : null;
  return {
    gain: fromMinor(gain, currency),
    roi: Number(roiHundredths(input)) / Number(SCALE),
    annual,
    months,
  };
}
