// VAT: add VAT to a net amount, or remove it from a gross amount (reverse VAT),
// at a rate given as the tax rates dataset's decimal string ("20", "9.975"). Pure: no
// DOM, no I/O.
//
// - The rate is an exact fraction n / d with a power-of-ten d (rateFraction); amounts are whole
//   minor units of the currency (minorDigits: JPY 0, GBP 2, BHD 3), and products are BigInt: an
//   amount of 10^12 minor units (1,000,000,000 BHD) times a numerator of up to 10^6 (99.9999 %)
//   passes Number.MAX_SAFE_INTEGER.
// - Add VAT: VAT = net × n / d. Remove VAT: VAT = gross × n / (d + n), i.e. gross × rate / (1 + rate).
// - Only the VAT amount is rounded: half up (half away from zero; amounts are never negative) to the
//   minor unit, on its exact value. The other figure is the entered amount plus or minus that VAT,
//   in whole minor units, so net + VAT = gross always holds exactly and the amount entered is never
//   changed.

import { rateFraction } from "../../data/tax-rates";
import { fromMinor, isCurrencyCode, minorDigits, toMinor } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** Add VAT (net → gross) or remove it (gross → net, "reverse VAT"). */
export const VAT_MODES = ["add", "remove"] as const;
export type VatMode = (typeof VAT_MODES)[number];

export const isVatMode = (value: unknown): value is VatMode =>
  typeof value === "string" && (VAT_MODES as readonly string[]).includes(value);

/** The largest amount, as on the other finance pages. */
export const MAX_AMOUNT = 1_000_000_000;

/** A typed rate: a percent from 0 to 100 with at most 4 decimals, as the dataset's rates. */
export const RATE_RULE: NumberRule = { min: 0, max: 100, decimals: 4 };

export interface VatInput {
  readonly mode: VatMode;
  /** In major units of `currency`: the net amount to add VAT to, or the gross amount to remove it from. */
  readonly amount: number;
  /** Percent as a decimal string, as the dataset stores it ("20", "9.975"). */
  readonly rate: string;
  readonly currency: string;
}

type VatKey = "mode" | "amount" | "rate" | "currency";
export type VatIssue = FinanceIssue<VatKey>;

/** All three in major units; net + vat = gross exactly. */
export interface VatResult {
  readonly net: number;
  readonly vat: number;
  readonly gross: number;
}

/** The amount's rule in a currency: 0 up to MAX_AMOUNT, at most the currency's minor digits. */
export function amountRule(currency: string): NumberRule {
  return { min: 0, max: MAX_AMOUNT, decimals: minorDigits(currency) };
}

/**
 * A typed rate as the dataset writes rates (no trailing zeros): 9.975 → "9.975", 20 → "20". Undefined
 * when it breaks RATE_RULE (see rateIssue for which rule).
 */
export function rateText(value: number): string | undefined {
  if (numberIssue(value, RATE_RULE) !== undefined) return undefined;
  return value.toFixed(RATE_RULE.decimals ?? 0).replace(/\.?0+$/, "") || "0";
}

/** The problem with a typed rate: `number`, `range` (0–100) or `decimals` (more than 4). */
export const rateIssue = (value: number) => numberIssue(value, RATE_RULE);

function parsedRate(rate: string): { numerator: bigint; denominator: bigint } | undefined {
  try {
    const { numerator, denominator } = rateFraction(rate);
    return { numerator: BigInt(numerator), denominator: BigInt(denominator) };
  } catch {
    return undefined;
  }
}

/**
 * Every rule the input breaks: `choice` on an unknown mode or currency and on a rate that is not a
 * percent string from 0 to 100 with up to 4 decimals; `number`, `range`, `decimals` on the amount.
 */
export function validateVat(input: VatInput): VatIssue[] {
  const issues: VatIssue[] = [];
  if (!isVatMode(input.mode)) issues.push({ key: "mode", code: "choice" });
  const known = isCurrencyCode(input.currency);
  const amount = numberIssue(
    input.amount,
    known ? amountRule(input.currency) : { min: 0, max: MAX_AMOUNT },
  );
  if (amount) issues.push({ key: "amount", code: amount });
  if (parsedRate(input.rate) === undefined) issues.push({ key: "rate", code: "choice" });
  if (!known) issues.push({ key: "currency", code: "choice" });
  return issues;
}

/** `n / d` rounded half up, for n ≥ 0 and d > 0. */
function divideHalfUp(n: bigint, d: bigint): bigint {
  const quotient = n / d;
  return 2n * (n % d) >= d ? quotient + 1n : quotient;
}

/**
 * The net, VAT and gross amounts for a valid input. Throws a RangeError on invalid input (it never
 * returns NaN, Infinity or -0).
 */
export function calculateVat(input: VatInput): VatResult {
  const issues = validateVat(input);
  const rate = parsedRate(input.rate);
  if (issues.length > 0 || rate === undefined) throw inputError("VAT", issues);
  const { currency } = input;
  const amount = BigInt(toMinor(input.amount, currency));
  const { numerator: n, denominator: d } = rate;
  const vat = divideHalfUp(amount * n, input.mode === "add" ? d : d + n);
  const [net, gross] = input.mode === "add" ? [amount, amount + vat] : [amount - vat, amount];
  const major = (minor: bigint) => fromMinor(Number(minor), currency);
  return { net: major(net), vat: major(vat), gross: major(gross) };
}

/**
 * The VAT fraction of a gross price, rate / (1 + rate), in lowest terms: "20" → 1/6, "5" → 1/21. For
 * the page copy (the reverse VAT section).
 */
export function vatFraction(rate: string): { numerator: number; denominator: number } {
  const parsed = parsedRate(rate);
  if (parsed === undefined) throw new RangeError(`Not a rate: ${rate}`);
  const { numerator: n, denominator: d } = parsed;
  let [a, b] = [n, d + n];
  while (b !== 0n) [a, b] = [b, a % b];
  const divisor = a === 0n ? 1n : a;
  return { numerator: Number(n / divisor), denominator: Number((d + n) / divisor) };
}
