// Car loan on the loan engine: vehicle price, optional sales tax, down payment and trade-in value
// give the amount financed, repaid monthly over a term in months. The tax rate is whatever the
// buyer enters (0 when the price already includes tax); no country rate is built in. Amounts in
// whole minor units.

import { fromMinor, isCurrencyCode, toMinor } from "./currency";
import {
  calculateLoan,
  NUMBER_RULES as LOAN_RULES,
  type LoanResult,
  smallestLoanMinor,
  validate,
} from "./loan";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

/** What the sales tax is charged on: the full price, or the price minus the trade-in value. */
export const TAX_BASES = ["price", "afterTradeIn"] as const;

type TaxBase = (typeof TAX_BASES)[number];

export interface CarLoanInput {
  readonly vehiclePrice: number;
  readonly downPayment: number;
  readonly tradeIn: number;
  /** Sales tax in percent; 0 for none. */
  readonly salesTaxRate: number;
  readonly taxBase: TaxBase;
  /** Nominal annual rate in percent, compounded monthly. */
  readonly annualRate: number;
  /** Whole months, 1 to 120. */
  readonly termMonths: number;
  /** `YYYY-MM-DD`. */
  readonly firstPaymentDate: string;
  readonly currency: string;
}

export const CAR_LOAN_RULES = {
  vehiclePrice: { min: LOAN_RULES.principal.min, max: LOAN_RULES.principal.max },
  downPayment: { min: 0, max: LOAN_RULES.principal.max },
  tradeIn: { min: 0, max: LOAN_RULES.principal.max },
  salesTaxRate: { min: 0, max: 100, decimals: 3 },
  termMonths: { min: 1, max: 120, decimals: 0 },
} as const satisfies Readonly<Record<string, NumberRule>>;

export type CarLoanIssue = FinanceIssue<keyof CarLoanInput>;

interface Amounts {
  readonly tax: number;
  readonly financed: number;
}

/** Sales tax (rounded half up to a minor unit) and the amount financed, in minor units. */
function amounts(input: CarLoanInput): Amounts {
  const minor = (value: number) => toMinor(value, input.currency);
  const price = minor(input.vehiclePrice);
  const tradeIn = minor(input.tradeIn);
  const taxable = input.taxBase === "afterTradeIn" ? price - tradeIn : price;
  const tax = Math.round((taxable * input.salesTaxRate) / 100);
  return { tax, financed: price + tax - minor(input.downPayment) - tradeIn };
}

/** Every invalid input, in input order; empty when the input is valid. */
export function validateCarLoan(input: CarLoanInput): CarLoanIssue[] {
  const issues: CarLoanIssue[] = [];
  for (const [key, rule] of Object.entries(CAR_LOAN_RULES) as [
    keyof typeof CAR_LOAN_RULES,
    NumberRule,
  ][]) {
    const code = numberIssue(input[key], rule);
    if (code) issues.push({ key, code });
  }
  if (!(TAX_BASES as readonly string[]).includes(input.taxBase)) {
    issues.push({ key: "taxBase", code: "choice" });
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
    issues.push({ key: issue.key as keyof CarLoanInput, code: issue.code });
  }
  const amountKeys: readonly string[] = [
    "vehiclePrice",
    "downPayment",
    "tradeIn",
    "salesTaxRate",
    "taxBase",
    "currency",
  ];
  if (!issues.some(({ key }) => amountKeys.includes(key)) && isCurrencyCode(input.currency)) {
    const { financed } = amounts(input);
    const smallest = smallestLoanMinor(input.currency);
    // A price that rounds below the smallest loan (0.4 in JPY is 0 yen) is the price's issue.
    if (toMinor(input.vehiclePrice, input.currency) < smallest) {
      issues.push({ key: "vehiclePrice", code: "range" });
    } else if (financed < smallest) {
      issues.push({ key: "downPayment", code: "exceeds" });
    } else if (financed > toMinor(LOAN_RULES.principal.max, input.currency)) {
      issues.push({ key: "vehiclePrice", code: "total" });
    }
  }
  return issues;
}

export interface CarLoanResult {
  readonly salesTax: number;
  /** Price plus tax, minus the down payment and the trade-in value: the amount borrowed. */
  readonly amountFinanced: number;
  /** Price plus tax plus interest: the down payment, the trade-in value and every payment. */
  readonly totalCost: number;
  readonly loan: LoanResult;
}

/** The car loan. Throws a RangeError naming every invalid input. */
export function calculateCarLoan(input: CarLoanInput): CarLoanResult {
  const issues = validateCarLoan(input);
  if (issues.length > 0) throw inputError("Car loan", issues);
  const { currency } = input;
  const { tax, financed } = amounts(input);
  const loan = calculateLoan({
    principal: fromMinor(financed, currency),
    annualRate: input.annualRate,
    termMonths: input.termMonths,
    frequency: "monthly",
    currency,
    extraPayment: 0,
    firstPaymentDate: input.firstPaymentDate,
  });
  const minor = (value: number) => toMinor(value, currency);
  return {
    salesTax: fromMinor(tax, currency),
    amountFinanced: fromMinor(financed, currency),
    totalCost: fromMinor(minor(input.vehiclePrice) + tax + minor(loan.totalInterest), currency),
    loan,
  };
}
