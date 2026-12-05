// Inflation: what an amount from one month is worth in another month, from the
// ratio of two monthly consumer price index values of one series (src/data/cpi).
// Pure: no DOM, no I/O. The caller passes the series' range and gaps to check the months, and the
// two index values to calculate; only one series is ever used, so its base year does not matter.
//
// - Equivalent amount = amount × CPI(to) / CPI(from), rounded half up to the currency's minor
//   unit. The index values are used exactly as stored: both are read as decimals and the quotient
//   is taken on integers (BigInt), so no float noise moves the rounding.
// - Change in prices = CPI(to) / CPI(from) − 1, in percent, rounded half up to CHANGE_DECIMALS on
//   the exact quotient. A "to" month before the "from" month works the same way: the amount is
//   taken back in time, and the change is the change from the "from" month to the "to" month.
// - Average yearly rate = (CPI(to) / CPI(from))^(12 / months) − 1 with the signed number of
//   months, so it is the same in both directions: the yearly rate from the earlier month to the
//   later one. Only for spans of MIN_ANNUAL_MONTHS or more; rounded half up to CHANGE_DECIMALS.
// - Half up is half away from zero (Python's ROUND_HALF_UP), for the negative changes of deflation.
// - A month without a value (a gap) or outside the series is invalid: never a neighboring month,
//   never an interpolated value.

import { isPeriod, monthIndex } from "../../data/cpi/schema";
import { fromMinor, minorDigits, toMinor } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** The currencies with an official monthly index in the CPI dataset. */
export const INFLATION_CURRENCIES = ["USD", "EUR", "GBP"] as const;
export type InflationCurrency = (typeof INFLATION_CURRENCIES)[number];

export const isInflationCurrency = (value: unknown): value is InflationCurrency =>
  typeof value === "string" && (INFLATION_CURRENCIES as readonly string[]).includes(value);

/** The largest amount, as on the other finance pages. */
export const MAX_AMOUNT = 1_000_000_000;
/** Decimals the change in prices and the average yearly rate are rounded to, in percent. */
export const CHANGE_DECIMALS = 2;
/** The shortest span, in months, with an average yearly rate. */
const MIN_ANNUAL_MONTHS = 12;

/** What the model needs to know of a series to check a month: its first and last month, its gaps. */
export interface SeriesSpan {
  readonly firstPeriod: string;
  readonly lastPeriod: string;
  /** Months without a value, "YYYY-MM". */
  readonly gaps: readonly string[];
}

export interface InflationInput {
  /** In major units of `currency`. */
  readonly amount: number;
  readonly currency: string;
  /** "YYYY-MM". */
  readonly from: string;
  readonly to: string;
}

/** The two index values of the input's months, from one series. */
export interface IndexValues {
  readonly from: number;
  readonly to: number;
}

type InflationKey = "amount" | "currency" | "from" | "to";
export type InflationIssue = FinanceIssue<InflationKey>;

export interface InflationResult {
  /** The amount, as entered, in major units. */
  readonly amount: number;
  /** The amount in the "to" month's money, rounded half up to the minor unit. */
  readonly value: number;
  /** Change in prices from the "from" month to the "to" month, percent, CHANGE_DECIMALS. */
  readonly change: number;
  /** Average yearly rate in percent, CHANGE_DECIMALS; null for spans under MIN_ANNUAL_MONTHS. */
  readonly annual: number | null;
  /** Months from the "from" month to the "to" month: negative when "to" is earlier. */
  readonly months: number;
}

/** The amount's rule in a currency: at least one minor unit, at most MAX_AMOUNT. */
export function amountRule(currency: string): NumberRule {
  const decimals = minorDigits(currency);
  return { min: 10 ** -decimals, max: MAX_AMOUNT, decimals };
}

/** `date`: not a "YYYY-MM" month. `range`: outside the series. `gap`: the agency has no value. */
export function periodIssue(
  span: SeriesSpan,
  period: string,
): "date" | "range" | "gap" | undefined {
  if (!isPeriod(period)) return "date";
  const month = monthIndex(period);
  if (month < monthIndex(span.firstPeriod) || month > monthIndex(span.lastPeriod)) return "range";
  return span.gaps.includes(period) ? "gap" : undefined;
}

/**
 * Every rule the input breaks, against the spans of the series by currency code. An unknown
 * currency, or one without a span, is a `choice` issue; its months are then not checked.
 */
export function validateInflation(
  input: InflationInput,
  spans: Readonly<Partial<Record<string, SeriesSpan>>>,
): InflationIssue[] {
  const issues: InflationIssue[] = [];
  const span = isInflationCurrency(input.currency) ? spans[input.currency] : undefined;
  const rule: NumberRule = span ? amountRule(input.currency) : { min: 0.01, max: MAX_AMOUNT };
  const amount = numberIssue(input.amount, rule);
  if (amount) issues.push({ key: "amount", code: amount });
  if (!span) {
    issues.push({ key: "currency", code: "choice" });
    return issues;
  }
  for (const key of ["from", "to"] as const) {
    const code = periodIssue(span, input[key]);
    if (code) issues.push({ key, code });
  }
  return issues;
}

/** A positive decimal as an integer and its decimals: 324.122 → 324122n, 3. As stored, no float. */
function decimal(value: number): { readonly digits: bigint; readonly scale: number } {
  // toFixed(12) gives the shortest decimals the stored value has (at most 3 in the dataset), and
  // never an exponent for the index's magnitudes.
  const [whole = "", fraction = ""] = value
    .toFixed(12)
    .replace(/\.?0+$/, "")
    .split(".");
  return { digits: BigInt(whole + fraction), scale: fraction.length };
}

/** Both values as integers on one scale. */
function common(a: number, b: number): readonly [bigint, bigint] {
  const x = decimal(a);
  const y = decimal(b);
  const scale = Math.max(x.scale, y.scale);
  return [x.digits * 10n ** BigInt(scale - x.scale), y.digits * 10n ** BigInt(scale - y.scale)];
}

/** `n / d` rounded half away from zero, for `d` > 0. */
function divideHalfUp(n: bigint, d: bigint): bigint {
  const size = n < 0n ? -n : n;
  const quotient = size / d;
  const rounded = 2n * (size % d) >= d ? quotient + 1n : quotient;
  return n < 0n ? -rounded : rounded;
}

/** `value` rounded half away from zero to `decimals`, without a negative zero. */
function roundHalfUp(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  const rounded = (Math.sign(value) * Math.round(Math.abs(value) * scale)) / scale;
  return rounded === 0 ? 0 : rounded;
}

const isIndexValue = (value: number) => Number.isFinite(value) && value > 0;

/**
 * The result for a valid input and its two index values. Throws a RangeError on an invalid
 * amount, currency or month, or on an index value that is not a positive number: it never
 * returns NaN or Infinity. The months' range and gaps are validateInflation's to check.
 */
export function calculateInflation(input: InflationInput, values: IndexValues): InflationResult {
  const issues: InflationIssue[] = [];
  if (!isInflationCurrency(input.currency)) issues.push({ key: "currency", code: "choice" });
  else {
    const amount = numberIssue(input.amount, amountRule(input.currency));
    if (amount) issues.push({ key: "amount", code: amount });
  }
  if (!isPeriod(input.from) || !isIndexValue(values.from))
    issues.push({ key: "from", code: "date" });
  if (!isPeriod(input.to) || !isIndexValue(values.to)) issues.push({ key: "to", code: "date" });
  if (issues.length > 0) throw inputError("Inflation", issues);

  const [from, to] = common(values.from, values.to);
  const minor = divideHalfUp(BigInt(toMinor(input.amount, input.currency)) * to, from);
  const change = divideHalfUp((to - from) * 100n * 10n ** BigInt(CHANGE_DECIMALS), from);
  const months = monthIndex(input.to) - monthIndex(input.from);
  const annual =
    Math.abs(months) >= MIN_ANNUAL_MONTHS
      ? roundHalfUp(((values.to / values.from) ** (12 / months) - 1) * 100, CHANGE_DECIMALS)
      : null;
  return {
    amount: input.amount,
    value: fromMinor(Number(minor), input.currency),
    change: Number(change) / 10 ** CHANGE_DECIMALS,
    annual,
    months,
  };
}
