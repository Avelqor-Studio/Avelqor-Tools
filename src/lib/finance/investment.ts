// Investment growth on the compound engine: a starting amount and monthly contributions
// grow at an expected annual return, taken as an effective annual rate (no compounding choice),
// less an optional yearly fee, and the result is also shown in today's money after inflation.
// Pure: no DOM, no I/O. Amounts keep full precision; the page rounds for display.

import { type Result, simulate, TIMINGS, type Timing } from "./compound";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";
import { netMonthlyRate, todaysMoney } from "./solve";

export interface InvestmentInput {
  readonly initialAmount: number;
  readonly monthlyContribution: number;
  /** Expected effective annual return in percent, before the fee. */
  readonly annualReturn: number;
  readonly years: number;
  /** Extra months on top of `years`. */
  readonly months: number;
  readonly timing: Timing;
  /** Yearly increase of the monthly contribution in percent, from month 13 on (a step-up). */
  readonly contributionIncrease: number;
  /** Yearly fee in percent of the balance; 0 for none. */
  readonly annualFee: number;
  /** Expected yearly inflation in percent, for the result in today's money; 0 shows none. */
  readonly inflation: number;
}

/** The compound interest page's ranges for the shared fields; a fee below 10 % keeps the factor positive. */
export const INVESTMENT_RULES = {
  initialAmount: { min: 0, max: 1_000_000_000 },
  monthlyContribution: { min: 0, max: 10_000_000 },
  // 6 decimals, so the compound interest page's effective annual rate carries over to the cent.
  annualReturn: { min: 0, max: 100, decimals: 6 },
  years: { min: 1, max: 100, decimals: 0 },
  months: { min: 0, max: 11, decimals: 0 },
  contributionIncrease: { min: 0, max: 100, decimals: 3 },
  annualFee: { min: 0, max: 10, decimals: 3 },
  inflation: { min: 0, max: 100, decimals: 3 },
} as const satisfies Readonly<Record<string, NumberRule>>;

export type InvestmentIssue = FinanceIssue<keyof InvestmentInput>;

/** Every invalid input, in input order; empty when the input is valid. */
export function validateInvestment(input: InvestmentInput): InvestmentIssue[] {
  const issues: InvestmentIssue[] = [];
  for (const [key, rule] of Object.entries(INVESTMENT_RULES) as [
    keyof typeof INVESTMENT_RULES,
    NumberRule,
  ][]) {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  }
  if (!(TIMINGS as readonly string[]).includes(input.timing)) {
    issues.push({ key: "timing", code: "choice" });
  }
  return issues;
}

interface InvestmentRow {
  /** 1-based year; the last one may cover fewer than 12 months. */
  readonly year: number;
  readonly contributions: number;
  /** Return in the year, after the fee. */
  readonly growth: number;
  readonly balance: number;
  /** The balance in today's money: divided by inflation since the start. */
  readonly realBalance: number;
}

export interface InvestmentResult {
  /** The monthly rate after the fee, as a fraction. */
  readonly monthlyRate: number;
  readonly months: number;
  readonly finalBalance: number;
  /** The final balance in today's money; equal to it with 0 % inflation. */
  readonly realFinalBalance: number;
  /** Starting amount included. */
  readonly totalContributions: number;
  /** Final balance minus contributions: the return after the fee. */
  readonly totalGrowth: number;
  /** What the fee costs: the final balance without the fee minus the one with it. 0 with no fee. */
  readonly feeCost: number;
  readonly yearly: readonly InvestmentRow[];
}

/** The investment's growth. Throws a RangeError naming every invalid input. */
export function calculateInvestment(input: InvestmentInput): InvestmentResult {
  const issues = validateInvestment(input);
  if (issues.length > 0) throw inputError("Investment", issues);
  const months = input.years * 12 + input.months;
  const run = (annualFee: number): Result =>
    simulate({
      initialDeposit: input.initialAmount,
      monthlyContribution: input.monthlyContribution,
      monthlyRate: netMonthlyRate(input.annualReturn, annualFee),
      months,
      timing: input.timing,
      contributionIncrease: input.contributionIncrease,
    });
  const result = run(input.annualFee);
  const feeCost = input.annualFee > 0 ? run(0).finalBalance - result.finalBalance : 0;
  let elapsed = 0;
  const yearly = result.yearly.map((row) => {
    elapsed += row.months;
    return {
      year: row.period,
      contributions: row.contributions,
      growth: row.interest,
      balance: row.endBalance,
      realBalance: todaysMoney(row.endBalance, input.inflation, elapsed),
    };
  });
  return {
    monthlyRate: result.monthlyRate,
    months,
    finalBalance: result.finalBalance,
    realFinalBalance: todaysMoney(result.finalBalance, input.inflation, months),
    totalContributions: result.totalContributions,
    totalGrowth: result.totalInterest,
    feeCost,
    yearly,
  };
}
