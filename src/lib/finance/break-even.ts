// Break-even: how many units must sell, and how much must come in, to cover the
// fixed costs of a period and an optional target profit (cost-volume-profit analysis). Pure: no
// DOM, no I/O.
//
// - Contribution per unit = price − variable cost per unit; contribution margin ratio =
//   contribution / price, in percent, rounded half up (away from zero) to RATIO_DECIMALS on the
//   exact quotient.
// - Break-even units = (fixed costs + target profit) / contribution, rounded UP to a whole unit:
//   a part of a unit can't be sold, and one unit fewer would leave the costs uncovered. The
//   quotient is taken on whole minor units (BigInt), so no float noise moves a whole number up.
// - Sales needed = those units × price, exact in minor units.
// - Fixed costs plus target of 0 gives 0 units and 0 sales, whatever the contribution.
// - A price at or below the variable cost (contribution ≤ 0) with costs to cover has no
//   break-even: selling more never covers them. That is a result of its own (`kind: "none"`),
//   never NaN, Infinity or a negative count.
// - Results are numbers only while they are exact in major units: sales over
//   Number.MAX_SAFE_INTEGER / 10^minorDigits minor units (maxExactSales) are a `total` issue on
//   the price, never a rounded or exponential figure. Below that bound the major-unit double is
//   close enough to print the right minor unit (USD up to 900,719,925,474.09, KWD up to
//   9,007,199,254.740); units are never more than the sales in minor units, the price being at
//   least one minor unit.

import { fromMinor, isCurrencyCode, minorDigits, toMinor } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** The largest amount in, in major units, as on the other finance pages. */
export const MAX_AMOUNT = 1_000_000_000;
/** Decimals of the contribution margin ratio, in percent. */
const RATIO_DECIMALS = 2;

export interface BreakEvenInput {
  /** Fixed costs of the period, in major units of `currency`. */
  readonly fixedCosts: number;
  /** Selling price per unit. */
  readonly price: number;
  /** Variable cost per unit. */
  readonly variableCost: number;
  /** Profit to make on top of the fixed costs; 0 for the plain break-even point. */
  readonly targetProfit: number;
  readonly currency: string;
}

type BreakEvenKey = keyof BreakEvenInput;
export type BreakEvenIssue = FinanceIssue<BreakEvenKey>;

interface Contribution {
  /** Price − variable cost per unit, major units; negative when the price is below the cost. */
  readonly contribution: number;
  /** Contribution as a share of the price, percent, RATIO_DECIMALS; null at a price of 0. */
  readonly ratio: number | null;
}

export type BreakEvenResult =
  | (Contribution & {
      readonly kind: "units";
      /** Whole units to sell. */
      readonly units: number;
      /** Units × price, major units, exact to the minor unit. */
      readonly sales: number;
    })
  | (Contribution & { readonly kind: "none" });

/** An amount's rule in `currency`: 0 up to MAX_AMOUNT, at most the currency's minor digits. */
export function amountRule(currency: string): NumberRule {
  return {
    min: 0,
    max: MAX_AMOUNT,
    ...(isCurrencyCode(currency) ? { decimals: minorDigits(currency) } : {}),
  };
}

const AMOUNTS = ["fixedCosts", "price", "variableCost", "targetProfit"] as const;

/** The largest sales, in minor units, whose major-unit double still reads to the minor unit. */
const maxExactSales = (currency: string): bigint =>
  BigInt(Number.MAX_SAFE_INTEGER) / 10n ** BigInt(minorDigits(currency));

/** `n / d` rounded half away from zero, for `d` > 0. */
function divideHalfUp(n: bigint, d: bigint): bigint {
  const size = n < 0n ? -n : n;
  const quotient = size / d;
  const rounded = 2n * (size % d) >= d ? quotient + 1n : quotient;
  return n < 0n ? -rounded : rounded;
}

interface Minor {
  readonly cover: bigint;
  readonly price: bigint;
  readonly contribution: bigint;
}

function minor(input: BreakEvenInput): Minor {
  const at = (value: number) => BigInt(toMinor(value, input.currency));
  const price = at(input.price);
  return {
    cover: at(input.fixedCosts) + at(input.targetProfit),
    price,
    contribution: price - at(input.variableCost),
  };
}

/** Whole units to sell, or null when there is no break-even; assumes a valid input. */
function unitsOf({ cover, contribution }: Minor): bigint | null {
  if (cover === 0n) return 0n;
  if (contribution <= 0n) return null;
  return (cover + contribution - 1n) / contribution;
}

/** Every rule the input breaks, in input order; empty when the input is valid. */
export function validateBreakEven(input: BreakEvenInput): BreakEvenIssue[] {
  if (!isCurrencyCode(input.currency)) return [{ key: "currency", code: "choice" }];
  const rule = amountRule(input.currency);
  const issues: BreakEvenIssue[] = [];
  for (const key of AMOUNTS) {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  }
  if (issues.length > 0) return issues;

  const values = minor(input);
  const units = unitsOf(values);
  if (units !== null && units * values.price > maxExactSales(input.currency)) {
    issues.push({ key: "price", code: "total" });
  }
  return issues;
}

/** The break-even point, or `kind: "none"` without one. Throws on invalid input. */
export function calculateBreakEven(input: BreakEvenInput): BreakEvenResult {
  const issues = validateBreakEven(input);
  if (issues.length > 0) throw inputError("Break-even", issues);
  const { currency } = input;
  const values = minor(input);
  const share = 10n ** BigInt(RATIO_DECIMALS);
  const base: Contribution = {
    contribution: fromMinor(Number(values.contribution), currency),
    ratio:
      values.price === 0n
        ? null
        : Number(divideHalfUp(values.contribution * 100n * share, values.price)) / Number(share),
  };
  const units = unitsOf(values);
  if (units === null) return { ...base, kind: "none" };
  return {
    ...base,
    kind: "units",
    units: Number(units),
    sales: fromMinor(Number(units * values.price), currency),
  };
}
