// The compound-interest engine, shared by the compound interest calculator and the savings family
// (investment, retirement, savings goal). Pure: no DOM and no I/O, so it runs in tests, the
// islands and the build. Values keep full precision; only the
// pages' display and export round, to the currency's minor unit.

/** Compounding periods per year; daily uses 365. */
export const COMPOUNDING = {
  annually: 1,
  semiannually: 2,
  quarterly: 4,
  monthly: 12,
  daily: 365,
} as const;

export type Compounding = keyof typeof COMPOUNDING;

/** When each monthly contribution is paid: end of month is the default. */
export const TIMINGS = ["end", "start"] as const;

export type Timing = (typeof TIMINGS)[number];

export interface Input {
  readonly initialDeposit: number;
  readonly monthlyContribution: number;
  /** Nominal annual rate in percent: 5 means 5 %. */
  readonly annualRate: number;
  readonly compounding: Compounding;
  readonly years: number;
  /** Extra months on top of `years`. */
  readonly months: number;
  readonly timing: Timing;
  /** Yearly increase of the monthly contribution in percent, applied from month 13 on. */
  readonly contributionIncrease: number;
}

type NumberKey = {
  [K in keyof Input]: Input[K] extends number ? K : never;
}[keyof Input];

interface NumberRule {
  readonly min: number;
  readonly max: number;
  /** Most decimals allowed; 0 means a whole number. No limit when absent. */
  readonly decimals?: number;
}

/**
 * Allowed range per number input: every min and max, 3 decimals for the rate, whole years
 * and months, and 3 decimals for the contribution increase.
 */
export const NUMBER_RULES: Readonly<Record<NumberKey, NumberRule>> = {
  initialDeposit: { min: 0, max: 1_000_000_000 },
  monthlyContribution: { min: 0, max: 10_000_000 },
  annualRate: { min: 0, max: 100, decimals: 3 },
  years: { min: 1, max: 100, decimals: 0 },
  months: { min: 0, max: 11, decimals: 0 },
  contributionIncrease: { min: 0, max: 100, decimals: 3 },
};

/** `number`: not a finite number. `range`, `decimals`: outside NUMBER_RULES. `choice`: unknown option. */
type IssueCode = "number" | "range" | "decimals" | "choice";

export interface Issue {
  readonly key: keyof Input;
  readonly code: IssueCode;
}

/** Every invalid input, in input order; empty when the input is valid. */
export function validate(input: Input): Issue[] {
  const issues: Issue[] = [];
  for (const [key, rule] of Object.entries(NUMBER_RULES) as [NumberKey, NumberRule][]) {
    const value = input[key];
    if (!Number.isFinite(value)) issues.push({ key, code: "number" });
    else if (value < rule.min || value > rule.max) issues.push({ key, code: "range" });
    else if (rule.decimals !== undefined && Number(value.toFixed(rule.decimals)) !== value) {
      issues.push({ key, code: "decimals" });
    }
  }
  if (!Object.hasOwn(COMPOUNDING, input.compounding)) {
    issues.push({ key: "compounding", code: "choice" });
  }
  if (!(TIMINGS as readonly string[]).includes(input.timing)) {
    issues.push({ key: "timing", code: "choice" });
  }
  return issues;
}

function describe({ key, code }: Issue): string {
  if (key === "compounding")
    return `"compounding" must be one of ${Object.keys(COMPOUNDING).join(", ")}`;
  if (key === "timing") return `"timing" must be one of ${TIMINGS.join(", ")}`;
  const { min, max, decimals } = NUMBER_RULES[key];
  if (code === "decimals") {
    return decimals === 0
      ? `"${key}" must be a whole number`
      : `"${key}" allows at most ${decimals} decimals`;
  }
  return `"${key}" must be a number from ${min} to ${max}`;
}

/**
 * The monthly rate with the same effective annual rate as `annualRate` compounded `n` times a
 * year: (1 + r/n)^(n/12) − 1. Computed with expm1/log1p, which stay exact at small
 * rates; 0 % gives 0. With `annually`, an effective annual rate becomes its monthly equivalent.
 */
export function monthlyRate(annualRate: number, compounding: Compounding): number {
  const n = COMPOUNDING[compounding];
  return Math.expm1((n / 12) * Math.log1p(annualRate / 100 / n));
}

export interface ScheduleRow {
  /** 1-based: the month number in a monthly schedule, the year number in a yearly one. */
  readonly period: number;
  /** Months the row covers: 1 in a monthly schedule; 12 in a yearly one, fewer for a final part-year. */
  readonly months: number;
  readonly contributions: number;
  readonly interest: number;
  readonly cumulativeContributions: number;
  readonly cumulativeInterest: number;
  readonly endBalance: number;
}

export interface Result {
  /** The equivalent monthly rate as a fraction (0.05 / 12 for 5 % compounded monthly). */
  readonly monthlyRate: number;
  readonly months: number;
  readonly finalBalance: number;
  /** Initial deposit included. */
  readonly totalContributions: number;
  readonly totalInterest: number;
  readonly yearly: readonly ScheduleRow[];
  readonly monthly: readonly ScheduleRow[];
}

/** A run of the month-by-month simulation with the monthly rate already worked out. */
export interface GrowthPlan {
  readonly initialDeposit: number;
  readonly monthlyContribution: number;
  /** As a fraction, above −1: a negative rate (a real return below inflation) shrinks the balance. */
  readonly monthlyRate: number;
  /** Whole months, 0 or more. */
  readonly months: number;
  readonly timing: Timing;
  /** Yearly increase of the monthly contribution in percent, applied from month 13 on. */
  readonly contributionIncrease: number;
}

/**
 * The month-by-month simulation behind `calculate`, for callers that validate their own inputs
 * and bring their own monthly rate (a return net of fees, a real return after inflation). It
 * does not validate: the callers' validators keep every value finite and the rate above −1.
 * Zero months give no rows and the initial deposit as the balance.
 */
export function simulate(plan: GrowthPlan): Result {
  const rate = plan.monthlyRate;
  const growth = 1 + plan.contributionIncrease / 100;
  const total = plan.months;

  const monthly: ScheduleRow[] = [];
  const yearly: ScheduleRow[] = [];
  let balance = plan.initialDeposit;
  let contributed = plan.initialDeposit;
  // The initial deposit counts as a contribution of period 1, so period contributions add up
  // to the total.
  let monthContributions = plan.initialDeposit;
  let yearContributions = plan.initialDeposit;
  let monthStartInterest = 0;
  let yearStartInterest = 0;

  for (let month = 1; month <= total; month++) {
    const contribution = plan.monthlyContribution * growth ** Math.floor((month - 1) / 12);
    if (plan.timing === "start") {
      balance += contribution;
      balance += balance * rate;
    } else {
      balance += balance * rate + contribution;
    }
    contributed += contribution;
    monthContributions += contribution;
    yearContributions += contribution;
    // Interest is what the balance holds beyond the contributions, so every row satisfies
    // endBalance = cumulativeContributions + cumulativeInterest (to float rounding), and 0 %
    // gives exactly 0.
    const cumulativeInterest = balance - contributed;
    monthly.push({
      period: month,
      months: 1,
      contributions: monthContributions,
      interest: cumulativeInterest - monthStartInterest,
      cumulativeContributions: contributed,
      cumulativeInterest,
      endBalance: balance,
    });
    monthContributions = 0;
    monthStartInterest = cumulativeInterest;

    if (month % 12 === 0 || month === total) {
      yearly.push({
        period: Math.ceil(month / 12),
        months: month % 12 || 12,
        contributions: yearContributions,
        interest: cumulativeInterest - yearStartInterest,
        cumulativeContributions: contributed,
        cumulativeInterest,
        endBalance: balance,
      });
      yearContributions = 0;
      yearStartInterest = cumulativeInterest;
    }
  }

  return {
    monthlyRate: rate,
    months: total,
    finalBalance: balance,
    totalContributions: contributed,
    totalInterest: balance - contributed,
    yearly,
    monthly,
  };
}

/** Runs the month-by-month simulation. Throws a RangeError naming every invalid input. */
export function calculate(input: Input): Result {
  const issues = validate(input);
  if (issues.length > 0) {
    throw new RangeError(`Compound interest input: ${issues.map(describe).join("; ")}`);
  }
  return simulate({
    initialDeposit: input.initialDeposit,
    monthlyContribution: input.monthlyContribution,
    monthlyRate: monthlyRate(input.annualRate, input.compounding),
    months: input.years * 12 + input.months,
    timing: input.timing,
    contributionIncrease: input.contributionIncrease,
  });
}
