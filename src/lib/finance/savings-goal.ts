// Savings goal on the compound engine, in two modes: the monthly amount that reaches a
// goal in a set time (the engine in reverse), or the time a set monthly amount takes. What is
// saved already earns interest from the first month. Pure: no DOM, no I/O. The solved monthly
// amount is rounded up to the currency's minor unit, so saving it reaches the goal.

import {
  COMPOUNDING,
  type Compounding,
  monthlyRate,
  simulate,
  TIMINGS,
  type Timing,
} from "./compound";
import { ceilMinor, fromMinor, isCurrencyCode } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";
import { monthsToTarget, requiredContribution, type Saving } from "./solve";

export const GOAL_MODES = ["monthly", "time"] as const;

/** `monthly`: how much to save each month. `time`: how long a monthly amount takes. */
type GoalMode = (typeof GOAL_MODES)[number];

/** The longest time the `time` mode looks ahead: 100 years. */
const MAX_GOAL_MONTHS = 1200;

export interface SavingsGoalInput {
  readonly mode: GoalMode;
  /** The target amount, in major units of `currency`. */
  readonly goal: number;
  readonly currentSavings: number;
  /** Nominal annual interest rate in percent, compounded per `compounding`. */
  readonly annualRate: number;
  readonly compounding: Compounding;
  /** Time to the goal (mode `monthly`): years plus months, at least 1 month in total. */
  readonly years: number;
  readonly months: number;
  /** What is saved each month (mode `time`). */
  readonly monthlyAmount: number;
  readonly timing: Timing;
  readonly currency: string;
}

export const SAVINGS_GOAL_RULES = {
  goal: { min: 0, max: 1_000_000_000 },
  currentSavings: { min: 0, max: 1_000_000_000 },
  annualRate: { min: 0, max: 100, decimals: 3 },
  years: { min: 0, max: 100, decimals: 0 },
  months: { min: 0, max: 11, decimals: 0 },
  monthlyAmount: { min: 0, max: 10_000_000 },
} as const satisfies Readonly<Record<string, NumberRule>>;

/** The goal's rule in `currency`: at least one minor unit (0.01 USD, 1 JPY, 0.001 KWD). */
export const goalRule = (currency: string): NumberRule => ({
  min: isCurrencyCode(currency) ? fromMinor(1, currency) : 0,
  max: SAVINGS_GOAL_RULES.goal.max,
});

export type SavingsGoalIssue = FinanceIssue<keyof SavingsGoalInput>;

/** Every invalid input the mode uses, in input order; empty when the input is valid. */
export function validateSavingsGoal(input: SavingsGoalInput): SavingsGoalIssue[] {
  const issues: SavingsGoalIssue[] = [];
  const check = (key: keyof typeof SAVINGS_GOAL_RULES, rule: NumberRule) => {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  };
  const known = <T extends string>(values: readonly T[], value: string) =>
    (values as readonly string[]).includes(value);
  if (!known(GOAL_MODES, input.mode)) issues.push({ key: "mode", code: "choice" });
  check("goal", goalRule(input.currency));
  check("currentSavings", SAVINGS_GOAL_RULES.currentSavings);
  check("annualRate", SAVINGS_GOAL_RULES.annualRate);
  if (!Object.hasOwn(COMPOUNDING, input.compounding)) {
    issues.push({ key: "compounding", code: "choice" });
  }
  if (input.mode === "monthly") {
    check("years", SAVINGS_GOAL_RULES.years);
    check("months", SAVINGS_GOAL_RULES.months);
    const lengthValid = !issues.some(({ key }) => key === "years" || key === "months");
    if (lengthValid && input.years * 12 + input.months < 1) {
      issues.push({ key: "years", code: "total" });
    }
  } else if (input.mode === "time") {
    check("monthlyAmount", SAVINGS_GOAL_RULES.monthlyAmount);
  }
  if (!known(TIMINGS, input.timing)) issues.push({ key: "timing", code: "choice" });
  if (!isCurrencyCode(input.currency)) issues.push({ key: "currency", code: "choice" });
  return issues;
}

/**
 * `reached`: what is saved already meets the goal. `interestOnly`: interest alone gets there in
 * time, so nothing needs saving each month. `saving`: the monthly amount (solved or given)
 * reaches the goal. `never`: the monthly amount does not reach it within 100 years.
 */
type GoalStatus = "reached" | "interestOnly" | "saving" | "never";

interface GoalRow {
  /** 1-based year; the last one may cover fewer than 12 months. */
  readonly year: number;
  readonly contributions: number;
  readonly interest: number;
  readonly balance: number;
}

export interface SavingsGoalResult {
  readonly status: GoalStatus;
  /** Saved each month: solved and rounded up (mode `monthly`), or as entered (mode `time`). */
  readonly monthlyAmount: number;
  /** Months to the goal: as entered (mode `monthly`), solved (mode `time`); null when `never`. */
  readonly months: number | null;
  /** The balance after `months`; at least the goal unless the status is `never`. */
  readonly finalBalance: number;
  /** What is saved already plus every monthly amount. */
  readonly totalContributions: number;
  readonly totalInterest: number;
  /** Year by year to the goal; empty when the goal is `reached` already or `never` reached. */
  readonly yearly: readonly GoalRow[];
}

/** The savings plan. Throws a RangeError naming every invalid input. */
export function calculateSavingsGoal(input: SavingsGoalInput): SavingsGoalResult {
  const issues = validateSavingsGoal(input);
  if (issues.length > 0) throw inputError("Savings goal", issues);
  const saving: Saving = {
    initial: input.currentSavings,
    monthlyRate: monthlyRate(input.annualRate, input.compounding),
    timing: input.timing,
  };
  const none = (status: GoalStatus, monthlyAmount: number, months: number | null) => ({
    status,
    monthlyAmount,
    months,
    finalBalance: input.currentSavings,
    totalContributions: input.currentSavings,
    totalInterest: 0,
    yearly: [],
  });
  const plan = (status: GoalStatus, monthlyAmount: number, months: number) => {
    const result = simulate({
      initialDeposit: saving.initial,
      monthlyContribution: monthlyAmount,
      monthlyRate: saving.monthlyRate,
      months,
      timing: saving.timing,
      contributionIncrease: 0,
    });
    return {
      status,
      monthlyAmount,
      months,
      finalBalance: result.finalBalance,
      totalContributions: result.totalContributions,
      totalInterest: result.totalInterest,
      yearly: result.yearly.map((row) => ({
        year: row.period,
        contributions: row.contributions,
        interest: row.interest,
        balance: row.endBalance,
      })),
    };
  };

  if (input.mode === "monthly") {
    const months = input.years * 12 + input.months;
    if (input.currentSavings >= input.goal) return none("reached", 0, months);
    const exact = requiredContribution(saving, input.goal, months);
    if (exact === 0) return plan("interestOnly", 0, months);
    return plan("saving", ceilMinor(exact, input.currency), months);
  }
  const months = monthsToTarget(saving, input.monthlyAmount, input.goal, MAX_GOAL_MONTHS);
  if (months === 0) return none("reached", input.monthlyAmount, 0);
  if (months === null) return none("never", input.monthlyAmount, null);
  return plan("saving", input.monthlyAmount, months);
}
