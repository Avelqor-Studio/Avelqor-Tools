// Mortgage on the loan engine: the home price and the down payment (an amount or a percentage of
// the price) give the loan amount; recurring monthly costs (property tax, home insurance, other
// costs) are added to the monthly payment but never amortized. Monthly payments only. No country
// rule, rate or default: no mortgage insurance, no tax rates. Amounts in whole minor units.

import { fromMinor, isCurrencyCode, toMinor } from "./currency";
import {
  calculateLoan,
  NUMBER_RULES as LOAN_RULES,
  type LoanResult,
  smallestLoanMinor,
  validate,
} from "./loan";
import { type FinanceIssue, inputError, type NumberRule, numberIssue } from "./rules";

export const DOWN_PAYMENT_MODES = ["amount", "percent"] as const;

export type DownPaymentMode = (typeof DOWN_PAYMENT_MODES)[number];

export interface MortgageInput {
  /** Purchase price, in major units of `currency`. */
  readonly homePrice: number;
  /** An amount in major units, or a percentage of the price, per `downPaymentMode`. */
  readonly downPayment: number;
  readonly downPaymentMode: DownPaymentMode;
  /** Nominal annual rate in percent, compounded monthly. */
  readonly annualRate: number;
  /** Whole years, 1 to 40. */
  readonly termYears: number;
  /** Monthly costs paid with the mortgage, in major units; 0 for none. */
  readonly propertyTax: number;
  readonly homeInsurance: number;
  readonly otherCosts: number;
  /** Fixed extra amount paid with every monthly payment; 0 for none. */
  readonly extraPayment: number;
  /** `YYYY-MM-DD`. */
  readonly firstPaymentDate: string;
  readonly currency: string;
}

export const MORTGAGE_RULES = {
  homePrice: { min: LOAN_RULES.principal.min, max: LOAN_RULES.principal.max },
  downPaymentAmount: { min: 0, max: LOAN_RULES.principal.max },
  downPaymentPercent: { min: 0, max: 100, decimals: 3 },
  termYears: { min: 1, max: 40, decimals: 0 },
  propertyTax: { min: 0, max: LOAN_RULES.principal.max },
  homeInsurance: { min: 0, max: LOAN_RULES.principal.max },
  otherCosts: { min: 0, max: LOAN_RULES.principal.max },
} as const satisfies Readonly<Record<string, NumberRule>>;

export type MortgageIssue = FinanceIssue<keyof MortgageInput>;

/** The rule the down payment is checked against in `mode`. */
export const downPaymentRule = (mode: DownPaymentMode): NumberRule =>
  mode === "percent" ? MORTGAGE_RULES.downPaymentPercent : MORTGAGE_RULES.downPaymentAmount;

/** The down payment in minor units: the amount, or the percentage of the price rounded half up. */
function downPaymentMinor(input: MortgageInput, priceMinor: number): number {
  return input.downPaymentMode === "percent"
    ? Math.round((priceMinor * input.downPayment) / 100)
    : toMinor(input.downPayment, input.currency);
}

/** Every invalid input, in input order; empty when the input is valid. */
export function validateMortgage(input: MortgageInput): MortgageIssue[] {
  const issues: MortgageIssue[] = [];
  const check = (key: keyof MortgageInput, value: number, rule: NumberRule) => {
    const code = numberIssue(value, rule);
    if (code) issues.push({ key, code });
  };
  const modeKnown = (DOWN_PAYMENT_MODES as readonly string[]).includes(input.downPaymentMode);
  check("homePrice", input.homePrice, MORTGAGE_RULES.homePrice);
  if (modeKnown) check("downPayment", input.downPayment, downPaymentRule(input.downPaymentMode));
  else issues.push({ key: "downPaymentMode", code: "choice" });
  check("termYears", input.termYears, MORTGAGE_RULES.termYears);
  check("propertyTax", input.propertyTax, MORTGAGE_RULES.propertyTax);
  check("homeInsurance", input.homeInsurance, MORTGAGE_RULES.homeInsurance);
  check("otherCosts", input.otherCosts, MORTGAGE_RULES.otherCosts);
  // The loan engine checks the rate, the extra payment, the date and the currency.
  for (const issue of validate({
    principal: 1,
    annualRate: input.annualRate,
    termMonths: 12,
    frequency: "monthly",
    currency: input.currency,
    extraPayment: input.extraPayment,
    firstPaymentDate: input.firstPaymentDate,
  })) {
    issues.push({ key: issue.key as keyof MortgageInput, code: issue.code });
  }
  const amountsValid = !issues.some(({ key }) =>
    ["homePrice", "downPayment", "downPaymentMode", "currency"].includes(key),
  );
  if (amountsValid && isCurrencyCode(input.currency)) {
    const price = toMinor(input.homePrice, input.currency);
    const smallest = smallestLoanMinor(input.currency);
    // A price that rounds below the smallest loan (0.4 in JPY is 0 yen) is the price's issue.
    if (price < smallest) issues.push({ key: "homePrice", code: "range" });
    else if (price - downPaymentMinor(input, price) < smallest) {
      issues.push({ key: "downPayment", code: "exceeds" });
    }
  }
  return issues;
}

export interface MortgageResult {
  /** The down payment as an amount, whichever way it was entered. */
  readonly downPayment: number;
  /** The down payment as a percentage of the price. */
  readonly downPaymentPercent: number;
  /** Home price minus down payment: the amount borrowed. */
  readonly loanAmount: number;
  /** Loan amount as a percentage of the price. */
  readonly loanToValue: number;
  /** Property tax, home insurance and other costs for one month. */
  readonly monthlyCosts: number;
  /** The regular principal-and-interest payment plus the monthly costs, without extra. */
  readonly totalMonthlyPayment: number;
  /** The amortization of the loan amount: principal and interest only. */
  readonly loan: LoanResult;
}

/** The mortgage. Throws a RangeError naming every invalid input. */
export function calculateMortgage(input: MortgageInput): MortgageResult {
  const issues = validateMortgage(input);
  if (issues.length > 0) throw inputError("Mortgage", issues);
  const { currency } = input;
  const minor = (value: number) => toMinor(value, currency);
  const price = minor(input.homePrice);
  const down = downPaymentMinor(input, price);
  const borrowed = price - down;
  const loan = calculateLoan({
    principal: fromMinor(borrowed, currency),
    annualRate: input.annualRate,
    termMonths: input.termYears * 12,
    frequency: "monthly",
    currency,
    extraPayment: input.extraPayment,
    firstPaymentDate: input.firstPaymentDate,
  });
  const costs = minor(input.propertyTax) + minor(input.homeInsurance) + minor(input.otherCosts);
  return {
    downPayment: fromMinor(down, currency),
    downPaymentPercent: (down / price) * 100,
    loanAmount: fromMinor(borrowed, currency),
    loanToValue: (borrowed / price) * 100,
    monthlyCosts: fromMinor(costs, currency),
    totalMonthlyPayment: fromMinor(minor(loan.payment) + costs, currency),
    loan,
  };
}
