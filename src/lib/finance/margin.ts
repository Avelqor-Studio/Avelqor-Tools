// Profit margin and markup: solve any one of cost, selling price and the
// percentage from the other two. Margin is profit as a share of the price, markup profit as a
// share of the cost: margin = (price − cost) / price, markup = (price − cost) / cost, and
// markup = m / (1 − m) for a margin m. Pure: no DOM, no I/O.
//
// Money is exact to the currency's minor unit: amounts are whole minor units, the
// percentage is whole thousandths of a percent (3 decimals), and a solved price or cost is the
// exact quotient of those integers rounded half up to one minor unit (BigInt, so no float noise
// at any size). The percentages are then worked out from the rounded amounts, so what the page
// shows always matches the amounts it shows. Losses are allowed: a price below the cost gives a
// negative profit, margin and markup.

import { fromMinor, isCurrencyCode, minorDigits, toMinor } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** Which percentage the page works with: margin (of the price) or markup (on the cost). */
const PRICING_BASES = ["margin", "markup"] as const;
export type PricingBasis = (typeof PRICING_BASES)[number];

/** What to work out from the other two. */
export const SOLVE_FOR = ["percent", "price", "cost"] as const;
export type SolveFor = (typeof SOLVE_FOR)[number];

export interface PricingInput {
  readonly basis: PricingBasis;
  readonly solve: SolveFor;
  /** In major units of `currency`; ignored when `solve` is `cost`. */
  readonly cost: number;
  /** In major units of `currency`; ignored when `solve` is `price`. */
  readonly price: number;
  /** Margin or markup (per `basis`) in percent (25 means 25 %); ignored when `solve` is `percent`. */
  readonly percent: number;
  readonly currency: string;
}

export interface PricingResult {
  /** In major units, exact to the minor unit. */
  readonly cost: number;
  readonly price: number;
  /** price − cost; negative for a loss. */
  readonly profit: number;
  /** Percent of the price; null at a price of 0, where no margin exists. */
  readonly margin: number | null;
  /** Percent of the cost; null at a cost of 0, where no markup exists. */
  readonly markup: number | null;
}

/** The largest amount in and out, in major units (as the savings goal). */
const MAX_AMOUNT = 1_000_000_000;

/**
 * Percent rules. A margin must stay below 100 % (the price would be infinite) and a markup above
 * −100 % (the price would be 0 or less); 3 decimals, so the bounds are the last values allowed.
 */
export const PERCENT_RULES = {
  margin: { min: -10_000, max: 99.999, decimals: 3 },
  markup: { min: -99.999, max: 100_000, decimals: 3 },
} as const satisfies Readonly<Record<PricingBasis, NumberRule>>;

/** An amount's rule in `currency`: 0 up to MAX_AMOUNT, at most the currency's minor digits. */
export function amountRule(currency: string): NumberRule {
  return {
    min: 0,
    max: MAX_AMOUNT,
    ...(isCurrencyCode(currency) ? { decimals: minorDigits(currency) } : {}),
  };
}

export type PricingIssue = FinanceIssue<keyof PricingInput>;

/** Thousandths of a percent in 100 %. */
const WHOLE = 100_000n;

const known = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value);

type Amount = "cost" | "price";

/** The two inputs a solve uses. */
const USES: Readonly<Record<SolveFor, readonly (Amount | "percent")[]>> = {
  percent: ["cost", "price"],
  price: ["cost", "percent"],
  cost: ["price", "percent"],
};

/**
 * The amount that can't be 0: the one a percentage is taken of (the price for a margin, the cost
 * for a markup), or the amount a price or cost is solved from, which would give 0 as well.
 */
function baseAmount({ basis, solve }: PricingInput): Amount {
  if (solve === "percent") return basis === "margin" ? "price" : "cost";
  return solve === "price" ? "cost" : "price";
}

/** `num / den` rounded half up, for num ≥ 0 and den > 0. */
const divideHalfUp = (num: bigint, den: bigint): bigint => (2n * num + den) / (2n * den);

/** The solved amount in minor units; assumes a valid input. */
function solvedMinor(input: PricingInput): bigint {
  const share = BigInt(Math.round(input.percent * 1000));
  const from = BigInt(toMinor(input.solve === "price" ? input.cost : input.price, input.currency));
  if (input.basis === "margin") {
    return input.solve === "price"
      ? divideHalfUp(from * WHOLE, WHOLE - share)
      : divideHalfUp(from * (WHOLE - share), WHOLE);
  }
  return input.solve === "price"
    ? divideHalfUp(from * (WHOLE + share), WHOLE)
    : divideHalfUp(from * WHOLE, WHOLE + share);
}

/** Every invalid input the solve uses, in input order; empty when the input is valid. */
export function validatePricing(input: PricingInput): PricingIssue[] {
  const issues: PricingIssue[] = [];
  if (!known(PRICING_BASES, input.basis)) issues.push({ key: "basis", code: "choice" });
  if (!known(SOLVE_FOR, input.solve)) issues.push({ key: "solve", code: "choice" });
  if (!isCurrencyCode(input.currency)) issues.push({ key: "currency", code: "choice" });
  if (issues.length > 0) return issues;

  const uses = USES[input.solve];
  const amount = amountRule(input.currency);
  for (const key of uses) {
    const rule = key === "percent" ? PERCENT_RULES[input.basis] : amount;
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  }
  if (issues.length > 0) return issues;

  const base = baseAmount(input);
  if (input[base] === 0) return [{ key: base, code: "zero" }];

  // A solved amount over the maximum is reported on the percentage that produced it.
  const max = BigInt(toMinor(MAX_AMOUNT, input.currency));
  if (input.solve !== "percent" && solvedMinor(input) > max) {
    issues.push({ key: "percent", code: "total" });
  }
  return issues;
}

/** Margin and markup in percent from amounts in minor units; null where the base is 0. */
function shares(cost: number, price: number): Pick<PricingResult, "margin" | "markup"> {
  const profit = price - cost;
  return {
    margin: price === 0 ? null : (profit / price) * 100,
    markup: cost === 0 ? null : (profit / cost) * 100,
  };
}

/** Solves the missing figure and works out profit, margin and markup. Throws on invalid input. */
export function calculatePricing(input: PricingInput): PricingResult {
  const issues = validatePricing(input);
  if (issues.length > 0) throw inputError("pricing", issues);
  const { currency } = input;
  const solved = input.solve === "percent" ? 0 : Number(solvedMinor(input));
  const cost = input.solve === "cost" ? solved : toMinor(input.cost, currency);
  const price = input.solve === "price" ? solved : toMinor(input.price, currency);
  return {
    cost: fromMinor(cost, currency),
    price: fromMinor(price, currency),
    profit: fromMinor(price - cost, currency),
    ...shares(cost, price),
  };
}

/**
 * The margin a markup amounts to on the same sale, k / (100 + k), both in percent (25 → 20). For
 * the markup page's conversion table. Throws on a markup outside PERCENT_RULES.markup.
 */
export function marginOfMarkup(markup: number): number {
  if (numberIssue(markup, PERCENT_RULES.markup)) {
    throw new RangeError(`marginOfMarkup: markup ${markup} is outside its rule`);
  }
  return (markup / (100 + markup)) * 100;
}
