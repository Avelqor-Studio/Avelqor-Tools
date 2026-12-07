// The Australian take-home pay model's inputs, results and input checks, without the model itself:
// the island imports this module to validate fields and type results, while the model and its rules
// load on their own after hydration (load-au.ts). Pure: no DOM, no I/O.

import { type FinanceIssue, type NumberRule, numberIssue } from "../finance/rules";

export const AU_PAY_PERIODS = ["year", "month", "fortnight", "week"] as const;
export type AuPayPeriod = (typeof AU_PAY_PERIODS)[number];
/**
 * Pay periods in a year, as the ATO's withholding schedule counts them: 52 weeks and 26 fortnights
 * (the rules' `payPeriods`, a test checks), and 12 months.
 */
export const AU_PERIODS_PER_YEAR: Readonly<Record<AuPayPeriod, number>> = {
  year: 1,
  month: 12,
  fortnight: 26,
  week: 52,
};

/** The largest pay for one period, as the other finance pages' amounts. */
export const AU_MAX_PAY = 1_000_000_000;
export const AU_PAY_RULE: NumberRule = { min: 0, max: AU_MAX_PAY, decimals: 2 };
/** Salary sacrificed to super for the same period, in dollars; at most the pay. */
export const AU_SACRIFICE_RULE: NumberRule = { min: 0, max: AU_MAX_PAY, decimals: 2 };

export interface AuTakeHomeInput {
  /** Gross pay for one `per` period, in dollars, before tax and before any salary sacrifice. */
  readonly pay: number;
  readonly per: AuPayPeriod;
  /** Repaying a study and training support loan (HELP and the other types). */
  readonly studyLoan: boolean;
  /** Salary sacrificed to super for one `per` period, in dollars; 0 for none. */
  readonly salarySacrifice: number;
}

type AuKey = keyof AuTakeHomeInput;
export type AuTakeHomeIssue = FinanceIssue<AuKey>;

/** The deductions, in the order a breakdown lists them. */
export const AU_DEDUCTIONS = ["incomeTax", "medicareLevy", "studyLoan", "salarySacrifice"] as const;
export type AuDeductionId = (typeof AU_DEDUCTIONS)[number];

/** One pay period, in dollars: gross, each deduction and the take-home pay, which add up exactly. */
export interface AuPeriod {
  readonly gross: number;
  readonly deductions: Readonly<Record<AuDeductionId, number>>;
  readonly takeHome: number;
}

export interface AuTakeHomeResult {
  /** Yearly figures in dollars. */
  readonly gross: number;
  /** Gross pay less salary sacrifice: what income tax, the Medicare levy and the offset use. */
  readonly taxableIncome: number;
  /** Income tax on the resident rates, before the low income tax offset. */
  readonly taxBeforeOffset: number;
  /** The low income tax offset the rates give, before the limit of the tax payable. */
  readonly lowIncomeTaxOffset: number;
  /** Taxable income plus salary sacrifice (a reportable super contribution). */
  readonly repaymentIncome: number;
  /** What the employer pays into super on top of pay: its minimum, for the year. */
  readonly superGuarantee: number;
  /** Super guarantee and salary sacrifice together, for the concessional contributions cap. */
  readonly concessionalContributions: number;
  readonly takeHome: number;
  readonly periods: Readonly<Record<AuPayPeriod, AuPeriod>>;
}

const includes = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

/** Every rule the input breaks. */
export function validateAuTakeHome(input: AuTakeHomeInput): AuTakeHomeIssue[] {
  const issues: AuTakeHomeIssue[] = [];
  const pay = numberIssue(input.pay, AU_PAY_RULE);
  if (pay) issues.push({ key: "pay", code: pay });
  if (!includes(AU_PAY_PERIODS, input.per)) issues.push({ key: "per", code: "choice" });
  if (typeof input.studyLoan !== "boolean") issues.push({ key: "studyLoan", code: "choice" });
  const sacrifice = numberIssue(input.salarySacrifice, AU_SACRIFICE_RULE);
  if (sacrifice) issues.push({ key: "salarySacrifice", code: sacrifice });
  else if (!pay && input.salarySacrifice > input.pay)
    issues.push({ key: "salarySacrifice", code: "exceeds" });
  return issues;
}
