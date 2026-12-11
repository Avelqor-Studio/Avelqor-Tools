// Dividend income and reinvestment, month by month. A holding bought at a starting share price
// pays a yearly dividend per share of `dividendYield` % of that price, raised by `dividendGrowth` %
// at the start of each later year, in `frequency` equal payments. The share price grows by
// `priceGrowth` % a year, compounded monthly. Each payment, less the tax on dividends, either buys
// more shares at the month's price (reinvested) or is kept as cash. Monthly contributions buy shares
// at the end of each month, after that month's payment, so they earn from the next payment on.
// Pure: no DOM, no I/O. Amounts keep full precision; the page rounds for display.

import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** Payments a year for each payout frequency. */
export const FREQUENCIES = { monthly: 12, quarterly: 4, semiannual: 2, annual: 1 } as const;

type Frequency = keyof typeof FREQUENCIES;

export interface DividendInput {
  readonly initialAmount: number;
  readonly monthlyContribution: number;
  /** Yearly dividend per share at the start, in percent of the starting share price. */
  readonly dividendYield: number;
  /** Yearly change of the dividend per share in percent, from year 2 on; negative for cuts. */
  readonly dividendGrowth: number;
  /** Yearly change of the share price in percent; negative for a fall. */
  readonly priceGrowth: number;
  readonly years: number;
  readonly frequency: Frequency;
  readonly reinvest: boolean;
  /** Tax taken from each dividend payment in percent; 0 for none. */
  readonly dividendTax: number;
}

/** A yield the visitor types; one worked out from a share price and a dividend has any decimals. */
export const YIELD_RULE: NumberRule = { min: 0, max: 100, decimals: 3 };

export const DIVIDEND_RULES = {
  initialAmount: { min: 0, max: 1_000_000_000 },
  monthlyContribution: { min: 0, max: 10_000_000 },
  dividendYield: { min: 0, max: 100 },
  // −100 % stops the dividend from year 2 on; the share price must stay above 0, so −99 %.
  dividendGrowth: { min: -100, max: 100, decimals: 3 },
  priceGrowth: { min: -99, max: 100, decimals: 3 },
  years: { min: 1, max: 100, decimals: 0 },
  dividendTax: { min: 0, max: 100, decimals: 3 },
} as const satisfies Readonly<Record<string, NumberRule>>;

export type DividendIssue = FinanceIssue<keyof DividendInput>;

/** Every invalid input, in input order; empty when the input is valid. */
export function validateDividend(input: DividendInput): DividendIssue[] {
  const issues: DividendIssue[] = [];
  for (const [key, rule] of Object.entries(DIVIDEND_RULES) as [
    keyof typeof DIVIDEND_RULES,
    NumberRule,
  ][]) {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  }
  if (!Object.hasOwn(FREQUENCIES, input.frequency)) {
    issues.push({ key: "frequency", code: "choice" });
  }
  if (typeof input.reinvest !== "boolean") issues.push({ key: "reinvest", code: "choice" });
  // `total`: the inputs are valid one by one, but a result of either choice is out of range.
  if (issues.length === 0 && !(withinRange(input, true) && withinRange(input, false))) {
    issues.push({ key: "years", code: "total" });
  }
  return issues;
}

/**
 * Amounts above this are refused: far past any real portfolio, yet with room for the page to scale
 * one into minor units (`× 1000`) and subtract two of them without reaching Infinity.
 */
const MAX_RESULT = 1e300;

/**
 * Whether every amount of a run, its year rows included, and its yield on cost stay within
 * MAX_RESULT. The dividend per share is money while the share price may fall towards 0, so
 * reinvesting at a collapsing price buys ever more shares and can run past the largest number a
 * double holds.
 */
function withinRange(input: DividendInput, reinvest: boolean): boolean {
  const result = run(input, reinvest);
  const amounts = [
    result.value,
    result.holding,
    result.cash,
    result.dividends,
    result.tax,
    result.finalYearGross,
    ...result.yearly.flatMap((row) => [row.contributions, row.dividends, row.value]),
    yieldOnCost(result, totalInvestedOf(input)),
  ];
  return amounts.every((amount) => Math.abs(amount) <= MAX_RESULT);
}

interface DividendRow {
  /** 1-based year. */
  readonly year: number;
  /** Paid in during the year, the starting amount included in year 1. */
  readonly contributions: number;
  /** Dividends after tax paid in the year, reinvested or kept. */
  readonly dividends: number;
  /** Shares times the year-end price, plus the dividends kept as cash so far. */
  readonly value: number;
}

interface Run {
  readonly value: number;
  readonly holding: number;
  readonly cash: number;
  readonly dividends: number;
  readonly tax: number;
  readonly finalYearGross: number;
  readonly finalYearNet: number;
  readonly yearly: readonly DividendRow[];
}

function run(input: DividendInput, reinvest: boolean): Run {
  const perYear = FREQUENCIES[input.frequency];
  const every = 12 / perYear;
  const priceStep = (1 + input.priceGrowth / 100) ** (1 / 12);
  const keep = 1 - input.dividendTax / 100;
  // The starting share price is 1, so shares are counted in starting-price units of money.
  let price = 1;
  let shares = input.initialAmount;
  let cash = 0;
  let dividends = 0;
  let tax = 0;
  let yearGross = 0;
  let yearNet = 0;
  let yearPaidIn = input.initialAmount;
  let perShare = input.dividendYield / 100;
  const yearly: DividendRow[] = [];
  for (let month = 1; month <= input.years * 12; month += 1) {
    if (month > 1 && month % 12 === 1) perShare *= 1 + input.dividendGrowth / 100;
    price *= priceStep;
    if (month % every === 0) {
      const gross = (shares * perShare) / perYear;
      const net = gross * keep;
      yearGross += gross;
      yearNet += net;
      dividends += net;
      tax += gross - net;
      if (reinvest) shares += net / price;
      else cash += net;
    }
    shares += input.monthlyContribution / price;
    yearPaidIn += input.monthlyContribution;
    if (month % 12 === 0) {
      yearly.push({
        year: month / 12,
        contributions: yearPaidIn,
        dividends: yearNet,
        value: shares * price + cash,
      });
      if (month < input.years * 12) {
        yearGross = 0;
        yearNet = 0;
        yearPaidIn = 0;
      }
    }
  }
  const holding = shares * price;
  return {
    value: holding + cash,
    holding,
    cash,
    dividends,
    tax,
    finalYearGross: yearGross,
    finalYearNet: yearNet,
    yearly,
  };
}

export interface DividendResult {
  /** The holding's value plus the dividends kept as cash. */
  readonly finalValue: number;
  /** Shares times the final share price. */
  readonly holdingValue: number;
  /** Dividends kept as cash; 0 when they are reinvested. */
  readonly cashDividends: number;
  /** Starting amount included. */
  readonly totalInvested: number;
  /** Every dividend payment after tax. */
  readonly totalDividends: number;
  /** Tax taken from the dividends; 0 with no tax. */
  readonly totalTax: number;
  /** Dividends after tax paid in the last year: the yearly income at the end. */
  readonly finalYearDividends: number;
  /** The last year's dividends before tax, in percent of the total invested; 0 with nothing invested. */
  readonly yieldOnCost: number;
  /**
   * The final value with the dividends reinvested minus the one with them kept as cash, whichever
   * is chosen: what reinvesting adds (negative when the share price falls faster than it pays).
   */
  readonly reinvestDifference: number;
  /** The final value with the dividends reinvested, and with them kept as cash. */
  readonly reinvestedValue: number;
  readonly cashValue: number;
  readonly yearly: readonly DividendRow[];
}

/** The dividends and the holding's value. Throws a RangeError naming every invalid input. */
/** The starting amount plus every monthly contribution. */
function totalInvestedOf(input: DividendInput): number {
  return input.initialAmount + input.monthlyContribution * input.years * 12;
}

/** The last year's dividends before tax, in percent of the total invested; 0 with nothing invested. */
function yieldOnCost(result: Run, totalInvested: number): number {
  return totalInvested > 0 ? (result.finalYearGross / totalInvested) * 100 : 0;
}

export function calculateDividend(input: DividendInput): DividendResult {
  const issues = validateDividend(input);
  if (issues.length > 0) throw inputError("Dividend", issues);
  const chosen = run(input, input.reinvest);
  const other = run(input, !input.reinvest);
  const totalInvested = totalInvestedOf(input);
  const withReinvest = input.reinvest ? chosen : other;
  const withCash = input.reinvest ? other : chosen;
  return {
    finalValue: chosen.value,
    holdingValue: chosen.holding,
    cashDividends: chosen.cash,
    totalInvested,
    totalDividends: chosen.dividends,
    totalTax: chosen.tax,
    finalYearDividends: chosen.finalYearNet,
    yieldOnCost: yieldOnCost(chosen, totalInvested),
    reinvestDifference: withReinvest.value - withCash.value,
    reinvestedValue: withReinvest.value,
    cashValue: withCash.value,
    yearly: chosen.yearly,
  };
}
