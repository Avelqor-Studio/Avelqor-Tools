// Personal loan on the loan engine, with an optional upfront fee (origination, arrangement or
// processing fee): an amount, or a percentage of the loan amount, either taken from the money paid
// out or added to the loan. The rate with the fee is the internal rate of return of the money
// received against the actual payments. Monthly payments only. Amounts in whole minor units.

import { fromMinor, isCurrencyCode, toMinor } from "./currency";
import {
  calculateLoan,
  NUMBER_RULES as LOAN_RULES,
  type LoanResult,
  smallestLoanMinor,
  validate,
} from "./loan";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

export const FEE_MODES = ["amount", "percent"] as const;

export type FeeMode = (typeof FEE_MODES)[number];

/** `deducted`: the fee comes out of the money paid out. `added`: the fee is borrowed too. */
export const FEE_TREATMENTS = ["deducted", "added"] as const;

type FeeTreatment = (typeof FEE_TREATMENTS)[number];

export interface PersonalLoanInput {
  /** The loan amount applied for, in major units of `currency`. */
  readonly amount: number;
  /** Nominal annual rate in percent, compounded monthly. */
  readonly annualRate: number;
  /** Whole months, 1 to 240. */
  readonly termMonths: number;
  /** An amount in major units, or a percentage of `amount`, per `feeMode`; 0 for none. */
  readonly fee: number;
  readonly feeMode: FeeMode;
  readonly feeTreatment: FeeTreatment;
  /** `YYYY-MM-DD`. */
  readonly firstPaymentDate: string;
  readonly currency: string;
}

export const PERSONAL_LOAN_RULES = {
  amount: { min: LOAN_RULES.principal.min, max: LOAN_RULES.principal.max },
  termMonths: { min: 1, max: 240, decimals: 0 },
  feeAmount: { min: 0, max: LOAN_RULES.principal.max },
  feePercent: { min: 0, max: 100, decimals: 3 },
} as const satisfies Readonly<Record<string, NumberRule>>;

export type PersonalLoanIssue = FinanceIssue<keyof PersonalLoanInput>;

/** The rule the fee is checked against in `mode`. */
export const feeRule = (mode: FeeMode): NumberRule =>
  mode === "percent" ? PERSONAL_LOAN_RULES.feePercent : PERSONAL_LOAN_RULES.feeAmount;

interface Amounts {
  readonly fee: number;
  /** What the borrower is paid out. */
  readonly received: number;
  /** What the schedule amortizes. */
  readonly borrowed: number;
}

function amounts(input: PersonalLoanInput): Amounts {
  const amount = toMinor(input.amount, input.currency);
  const fee =
    input.feeMode === "percent"
      ? Math.round((amount * input.fee) / 100)
      : toMinor(input.fee, input.currency);
  return input.feeTreatment === "added"
    ? { fee, received: amount, borrowed: amount + fee }
    : { fee, received: amount - fee, borrowed: amount };
}

/** Every invalid input, in input order; empty when the input is valid. */
export function validatePersonalLoan(input: PersonalLoanInput): PersonalLoanIssue[] {
  const issues: PersonalLoanIssue[] = [];
  const check = (key: keyof PersonalLoanInput, value: number, rule: NumberRule) => {
    const code = numberIssue(value, rule);
    if (code) issues.push({ key, code });
  };
  check("amount", input.amount, PERSONAL_LOAN_RULES.amount);
  check("termMonths", input.termMonths, PERSONAL_LOAN_RULES.termMonths);
  const modeKnown = (FEE_MODES as readonly string[]).includes(input.feeMode);
  if (modeKnown) check("fee", input.fee, feeRule(input.feeMode));
  else issues.push({ key: "feeMode", code: "choice" });
  if (!(FEE_TREATMENTS as readonly string[]).includes(input.feeTreatment)) {
    issues.push({ key: "feeTreatment", code: "choice" });
  }
  for (const issue of validate({
    principal: 1,
    annualRate: input.annualRate,
    termMonths: 1,
    frequency: "monthly",
    currency: input.currency,
    extraPayment: 0,
    firstPaymentDate: input.firstPaymentDate,
  })) {
    issues.push({ key: issue.key as keyof PersonalLoanInput, code: issue.code });
  }
  const amountKeys: readonly string[] = ["amount", "fee", "feeMode", "feeTreatment", "currency"];
  if (!issues.some(({ key }) => amountKeys.includes(key)) && isCurrencyCode(input.currency)) {
    const { received, borrowed } = amounts(input);
    // The amount borrowed is never below the amount, so once the amount is a loan the engine
    // takes (0.4 in JPY rounds to 0 yen, which it doesn't), only the money received can run out:
    // at least one minor unit must be paid out.
    if (toMinor(input.amount, input.currency) < smallestLoanMinor(input.currency)) {
      issues.push({ key: "amount", code: "range" });
    } else if (received < 1) issues.push({ key: "fee", code: "exceeds" });
    else if (borrowed > toMinor(LOAN_RULES.principal.max, input.currency)) {
      issues.push({ key: "amount", code: "total" });
    }
  }
  return issues;
}

/**
 * The rate per period at which the payments, discounted, are worth `amount`: the internal rate
 * of return of receiving `amount` now and paying `payments[k]` at the end of period k + 1. Found
 * by bisection, so it always converges. Throws a RangeError when the payments add up to less
 * than `amount` (no rate of 0 or more fits), which a loan with a fee never does.
 */
export function internalRate(amount: number, payments: readonly number[]): number {
  if (!(amount > 0) || payments.length === 0) {
    throw new RangeError("internalRate needs a positive amount and at least one payment");
  }
  const presentValue = (rate: number): number => {
    const factor = 1 / (1 + rate);
    let discount = 1;
    let total = 0;
    for (const payment of payments) {
      discount *= factor;
      total += payment * discount;
    }
    return total;
  };
  const excess = presentValue(0) - amount;
  if (excess < 0) throw new RangeError("The payments add up to less than the amount");
  if (excess === 0) return 0;
  let low = 0;
  let high = 1;
  while (presentValue(high) > amount) high *= 2;
  for (let step = 0; step < 200 && high - low > 1e-15; step++) {
    const middle = (low + high) / 2;
    if (presentValue(middle) > amount) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export interface PersonalLoanResult {
  readonly fee: number;
  /** The money paid out to the borrower. */
  readonly amountReceived: number;
  /** The amount the schedule repays: the loan amount, plus the fee when it is added. */
  readonly amountBorrowed: number;
  /** Total interest plus the fee: what the loan costs beyond the money received. */
  readonly totalCost: number;
  /**
   * The rate with the fee on the same basis as the rate entered: the monthly internal rate × 12,
   * in percent. Equal to the entered rate, up to rounding, when there is no fee.
   */
  readonly annualRateWithFee: number;
  /** The monthly internal rate compounded over 12 months, in percent. */
  readonly effectiveAnnualRate: number;
  readonly loan: LoanResult;
}

/** The personal loan. Throws a RangeError naming every invalid input. */
export function calculatePersonalLoan(input: PersonalLoanInput): PersonalLoanResult {
  const issues = validatePersonalLoan(input);
  if (issues.length > 0) throw inputError("Personal loan", issues);
  const { currency } = input;
  const { fee, received, borrowed } = amounts(input);
  const loan = calculateLoan({
    principal: fromMinor(borrowed, currency),
    annualRate: input.annualRate,
    termMonths: input.termMonths,
    frequency: "monthly",
    currency,
    extraPayment: 0,
    firstPaymentDate: input.firstPaymentDate,
  });
  const rate = internalRate(
    received,
    loan.schedule.map((row) => toMinor(row.payment, currency)),
  );
  return {
    fee: fromMinor(fee, currency),
    amountReceived: fromMinor(received, currency),
    amountBorrowed: fromMinor(borrowed, currency),
    totalCost: fromMinor(toMinor(loan.totalInterest, currency) + fee, currency),
    annualRateWithFee: rate * 12 * 100,
    effectiveAnnualRate: Math.expm1(12 * Math.log1p(rate)) * 100,
    loan,
  };
}
