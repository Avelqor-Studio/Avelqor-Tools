// Retirement on the compound engine, in today's money: every amount is deflated by the
// expected inflation, so returns are real returns ((1 + r) / (1 + π) − 1) and the monthly
// contribution, the income wanted and the other income keep their buying power (they rise with
// prices). Two phases: saving until the retirement age (contributions at the end of each month),
// then withdrawals at the start of each month until the plan ends. No country rule, tax, pension
// scheme or recommended rate: every rate is the user's assumption. Pure: no DOM, no I/O.

import { simulate } from "./compound";
import { ceilMinor, isCurrencyCode } from "./currency";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";
import {
  drawdownMonths,
  inflationFactor,
  presentValue,
  realMonthlyRate,
  requiredContribution,
} from "./solve";

export interface RetirementInput {
  /** Whole years. The retirement age is at least the current age; the plan ends after it. */
  readonly currentAge: number;
  readonly retirementAge: number;
  readonly planUntilAge: number;
  readonly currentSavings: number;
  /** Saved each month until retirement, in today's money. */
  readonly monthlyContribution: number;
  /** Expected effective annual returns in percent, before and during retirement. */
  readonly returnBefore: number;
  readonly returnAfter: number;
  /** Expected yearly inflation in percent. */
  readonly inflation: number;
  /** Income wanted each month in retirement, in today's money. */
  readonly desiredIncome: number;
  /** A pension or other income each month in retirement, in today's money. */
  readonly otherIncome: number;
  readonly currency: string;
}

const AGE: NumberRule = { min: 15, max: 120, decimals: 0 };
const RATE: NumberRule = { min: 0, max: 100, decimals: 3 };
const MONTHLY: NumberRule = { min: 0, max: 10_000_000 };

export const RETIREMENT_RULES = {
  currentAge: AGE,
  retirementAge: AGE,
  planUntilAge: AGE,
  currentSavings: { min: 0, max: 1_000_000_000 },
  monthlyContribution: MONTHLY,
  returnBefore: RATE,
  returnAfter: RATE,
  inflation: RATE,
  desiredIncome: MONTHLY,
  otherIncome: MONTHLY,
} as const satisfies Readonly<Record<string, NumberRule>>;

export type RetirementIssue = FinanceIssue<keyof RetirementInput>;

/**
 * Every invalid input, in input order; empty when the input is valid. A retirement age below the
 * current age, or a plan that ends at or before retirement, is an `order` issue on the later age.
 */
export function validateRetirement(input: RetirementInput): RetirementIssue[] {
  const issues: RetirementIssue[] = [];
  for (const [key, rule] of Object.entries(RETIREMENT_RULES) as [
    keyof typeof RETIREMENT_RULES,
    NumberRule,
  ][]) {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  }
  const valid = (key: keyof RetirementInput) => !issues.some((issue) => issue.key === key);
  if (valid("currentAge") && valid("retirementAge") && input.retirementAge < input.currentAge) {
    issues.push({ key: "retirementAge", code: "order" });
  }
  if (
    valid("retirementAge") &&
    valid("planUntilAge") &&
    input.planUntilAge <= input.retirementAge
  ) {
    issues.push({ key: "planUntilAge", code: "order" });
  }
  if (!isCurrencyCode(input.currency)) issues.push({ key: "currency", code: "choice" });
  return issues;
}

interface RetirementRow {
  /** Age at the end of the year. */
  readonly age: number;
  /** Contributions in the year (current savings not included). */
  readonly paidIn: number;
  /** Withdrawals in the year. */
  readonly withdrawn: number;
  /** Real return in the year. */
  readonly growth: number;
  readonly balance: number;
}

/** An age in whole years and months. */
export interface Age {
  readonly years: number;
  readonly months: number;
}

export interface RetirementResult {
  readonly monthsToRetirement: number;
  readonly monthsInRetirement: number;
  /** Savings at the retirement age, in today's money. */
  readonly savingsAtRetirement: number;
  /** The same savings in the money of that year: grown by inflation. */
  readonly savingsAtRetirementNominal: number;
  /** Current savings plus every contribution, in today's money. */
  readonly totalPaidIn: number;
  /** The income wanted minus the other income, never below 0: what savings must pay each month. */
  readonly monthlyWithdrawal: number;
  /** What pays the withdrawal from the retirement age to the end of the plan, in today's money. */
  readonly neededAtRetirement: number;
  /** How much the savings fall short of what is needed; 0 when they cover it. */
  readonly gap: number;
  /** How much the savings are above what is needed; 0 when they fall short. */
  readonly surplus: number;
  /**
   * The extra each month, on top of the contribution, that closes the gap by the retirement age,
   * rounded up to the minor unit; 0 without a gap; null when there is a gap and no time left to
   * save (retirement age = current age).
   */
  readonly extraMonthly: number | null;
  /** Full monthly withdrawals the savings pay; null when they never run out. */
  readonly monthsLasting: number | null;
  /** The age at which the savings can no longer pay a full month; null when they never run out. */
  readonly runOutAge: Age | null;
  /** Year by year: saving to the retirement age, then withdrawing to the end of the plan or until the money runs out. */
  readonly yearly: readonly RetirementRow[];
}

/** The withdrawal phase month by month, at the start of each month, summed by year of age. */
function drawdownRows(
  start: number,
  withdrawal: number,
  rate: number,
  months: number,
  retirementAge: number,
): RetirementRow[] {
  const rows: RetirementRow[] = [];
  let balance = start;
  let yearStart = start;
  let withdrawn = 0;
  for (let month = 1; month <= months; month++) {
    // What is left after the last full withdrawal is paid out; float noise counts as nothing.
    const paid = Math.min(withdrawal, balance);
    withdrawn += paid;
    balance = balance - paid <= withdrawal * 1e-9 ? 0 : (balance - paid) * (1 + rate);
    if (month % 12 === 0 || month === months || balance === 0) {
      rows.push({
        age: retirementAge + Math.ceil(month / 12),
        paidIn: 0,
        withdrawn,
        growth: balance - yearStart + withdrawn,
        balance,
      });
      if (balance === 0 && withdrawal > 0) break;
      yearStart = balance;
      withdrawn = 0;
    }
  }
  return rows;
}

/** The retirement plan. Throws a RangeError naming every invalid input. */
export function calculateRetirement(input: RetirementInput): RetirementResult {
  const issues = validateRetirement(input);
  if (issues.length > 0) throw inputError("Retirement", issues);
  const monthsToRetirement = (input.retirementAge - input.currentAge) * 12;
  const monthsInRetirement = (input.planUntilAge - input.retirementAge) * 12;
  const rateBefore = realMonthlyRate(input.returnBefore, input.inflation);
  const rateAfter = realMonthlyRate(input.returnAfter, input.inflation);

  const saving = simulate({
    initialDeposit: input.currentSavings,
    monthlyContribution: input.monthlyContribution,
    monthlyRate: rateBefore,
    months: monthsToRetirement,
    timing: "end",
    contributionIncrease: 0,
  });
  const savings = saving.finalBalance;
  const monthlyWithdrawal = Math.max(0, input.desiredIncome - input.otherIncome);
  const needed = presentValue(monthlyWithdrawal, rateAfter, monthsInRetirement, "start");
  const gap = Math.max(0, needed - savings);

  let extraMonthly: number | null = 0;
  if (gap > 0) {
    extraMonthly =
      monthsToRetirement > 0
        ? ceilMinor(
            requiredContribution(
              { initial: 0, monthlyRate: rateBefore, timing: "end" },
              gap,
              monthsToRetirement,
            ),
            input.currency,
          )
        : null;
  }

  const lasting = drawdownMonths(savings, monthlyWithdrawal, rateAfter, "start");
  // A whole number of months computed through logs can land a hair below it.
  const monthsLasting = Number.isFinite(lasting) ? Math.floor(lasting + 1e-9) : null;
  const runOut = monthsLasting === null ? null : input.retirementAge * 12 + monthsLasting;

  const yearly: RetirementRow[] = saving.yearly.map((row) => ({
    age: input.currentAge + row.period,
    paidIn: row.contributions - (row.period === 1 ? input.currentSavings : 0),
    withdrawn: 0,
    growth: row.interest,
    balance: row.endBalance,
  }));
  yearly.push(
    ...drawdownRows(savings, monthlyWithdrawal, rateAfter, monthsInRetirement, input.retirementAge),
  );

  return {
    monthsToRetirement,
    monthsInRetirement,
    savingsAtRetirement: savings,
    savingsAtRetirementNominal: savings * inflationFactor(input.inflation, monthsToRetirement),
    totalPaidIn: saving.totalContributions,
    monthlyWithdrawal,
    neededAtRetirement: needed,
    gap,
    surplus: Math.max(0, savings - needed),
    extraMonthly,
    monthsLasting,
    runOutAge: runOut === null ? null : { years: Math.floor(runOut / 12), months: runOut % 12 },
    yearly,
  };
}
