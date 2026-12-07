// The UK take-home pay model's inputs, results and input checks, without the model itself: the
// island imports this module to validate fields and type results, while the model and its rules
// load on their own after hydration (load.ts). Pure: no DOM, no I/O.

import type { UkRegion } from "../../data/payroll/schema";
import { UK_REGIONS } from "../../data/payroll/schema";
import { type FinanceIssue, type NumberRule, numberIssue } from "../finance/rules";

export { UK_REGIONS };

export const PAY_PERIODS = ["year", "month", "week"] as const;
export type PayPeriod = (typeof PAY_PERIODS)[number];
/** Pay periods in a year: HMRC's employer tables give yearly, monthly and weekly figures. */
export const PERIODS_PER_YEAR: Readonly<Record<PayPeriod, number>> = {
  year: 1,
  month: 12,
  week: 52,
};

export const STUDENT_LOANS = ["none", "plan-1", "plan-2", "plan-4", "plan-5"] as const;
type StudentLoan = (typeof STUDENT_LOANS)[number];

export const PENSION_METHODS = ["net-pay", "relief-at-source"] as const;
type PensionMethod = (typeof PENSION_METHODS)[number];

/** The largest pay for one period, as the other finance pages' amounts. */
export const MAX_PAY = 1_000_000_000;
export const PAY_RULE: NumberRule = { min: 0, max: MAX_PAY, decimals: 2 };
/** The pension contribution as a percentage of gross pay, up to all of it. */
export const PENSION_RULE: NumberRule = { min: 0, max: 100, decimals: 2 };

export interface UkTakeHomeInput {
  /** Gross pay for one `per` period, in pounds. */
  readonly pay: number;
  readonly per: PayPeriod;
  readonly region: UkRegion;
  readonly studentLoan: StudentLoan;
  readonly postgraduateLoan: boolean;
  /** Percent of gross pay; 0 for none. */
  readonly pensionPercent: number;
  readonly pensionMethod: PensionMethod;
}

type UkKey = keyof UkTakeHomeInput;
export type UkTakeHomeIssue = FinanceIssue<UkKey>;

/** The deductions, in the order a breakdown lists them. */
export const DEDUCTIONS = [
  "incomeTax",
  "nationalInsurance",
  "studentLoan",
  "postgraduateLoan",
  "pension",
] as const;
export type DeductionId = (typeof DEDUCTIONS)[number];

/** One pay period, in pounds: gross, each deduction and the take-home pay, which add up exactly. */
export interface UkPeriod {
  readonly gross: number;
  readonly deductions: Readonly<Record<DeductionId, number>>;
  readonly takeHome: number;
}

export interface UkTakeHomeResult {
  /** Yearly figures in pounds. */
  readonly gross: number;
  /** What goes into the pension: the percentage of gross pay. */
  readonly pensionContribution: number;
  /** Relief at source: the basic-rate relief the scheme adds; 0 for net pay. */
  readonly pensionRelief: number;
  /** Gross pay less a net pay pension contribution: the income Income Tax and the taper use. */
  readonly taxedPay: number;
  readonly personalAllowance: number;
  readonly taxableIncome: number;
  /** The taxable income in each Income Tax band of the region, lowest first. */
  readonly bands: readonly {
    readonly id: string;
    readonly rate: string;
    readonly amount: number;
  }[];
  readonly takeHome: number;
  readonly periods: Readonly<Record<PayPeriod, UkPeriod>>;
}

const includes = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

/** Every rule the input breaks. */
export function validateUkTakeHome(input: UkTakeHomeInput): UkTakeHomeIssue[] {
  const issues: UkTakeHomeIssue[] = [];
  const pay = numberIssue(input.pay, PAY_RULE);
  if (pay) issues.push({ key: "pay", code: pay });
  if (!includes(PAY_PERIODS, input.per)) issues.push({ key: "per", code: "choice" });
  if (!includes(UK_REGIONS, input.region)) issues.push({ key: "region", code: "choice" });
  if (!includes(STUDENT_LOANS, input.studentLoan))
    issues.push({ key: "studentLoan", code: "choice" });
  if (typeof input.postgraduateLoan !== "boolean")
    issues.push({ key: "postgraduateLoan", code: "choice" });
  const pension = numberIssue(input.pensionPercent, PENSION_RULE);
  if (pension) issues.push({ key: "pensionPercent", code: pension });
  if (!includes(PENSION_METHODS, input.pensionMethod))
    issues.push({ key: "pensionMethod", code: "choice" });
  return issues;
}
