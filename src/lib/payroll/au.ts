// Australian take-home pay for an employee who is a resident for tax purposes for the full year and
// claims the tax-free threshold, from the Australian payroll rules (src/data/payroll/au.json):
// income tax on the resident rates, the low income tax offset, the Medicare levy, a compulsory
// study and training loan repayment, and salary sacrifice to super. Pure: no DOM, no I/O.
//
// Worked on the income year, as one steady salary: the yearly pay, each yearly deduction, then the
// month (÷ 12), the fortnight (÷ 26) and the week (÷ 52). Amounts are whole cents (BigInt), and
// every figure is kept exact until its line is rounded once to the nearest cent (an exact half cent
// down, as the shared pay-period split).
// - Salary sacrifice: comes off gross pay before tax, so taxable income is gross pay less it. It
//   still counts for the super guarantee and, as a reportable super contribution, for repayment
//   income.
// - Income tax: the resident row the taxable income falls in, "base plus so many cents for each $1
//   over" its threshold; less the low income tax offset, never below 0.
// - Medicare levy: the full rate on taxable income. The low-income reduction is not applied while
//   the rules say its thresholds are not published for the year (the caller says so).
// - Study loan: on repayment income (taxable income plus salary sacrifice), marginal rows above the
//   threshold, then a percentage of the whole repayment income from the top row's start.
// - Super guarantee: the rate on gross pay (qualifying earnings, salary sacrifice included) up to
//   the maximum contribution base. Paid by the employer on top of pay: never a deduction.

import type { AuPayrollRules, AuRateRow } from "../../data/payroll/au-schema";
import type { Figure, Rule } from "../../data/payroll/schema";
import { inputError } from "../finance/rules";
import {
  AU_DEDUCTIONS,
  AU_PAY_PERIODS,
  AU_PERIODS_PER_YEAR,
  type AuDeductionId,
  type AuPayPeriod,
  type AuPeriod,
  type AuTakeHomeInput,
  type AuTakeHomeResult,
  validateAuTakeHome,
} from "./au-input";
import {
  above,
  addFractions,
  atLeastZero,
  type Deduction,
  type Fraction,
  type PeriodFigures,
  percentFraction,
  perPeriod,
  type Rounding,
  roundFraction,
} from "./core";

const CENT_HALF_DOWN: Rounding = { mode: "half-down", step: 1n };

/** A money Figure in cents. */
export const cents = (figure: Figure): bigint => {
  const [whole = "0", decimals = ""] = figure.value.split(".");
  return BigInt(whole) * 100n + BigInt(decimals.padEnd(2, "0") || "0");
};

const whole = (amount: bigint): Fraction => ({ n: amount, d: 1n });

/** The rule's name, or the model refuses rules it does not implement. */
function expectRule(rule: Rule, name: string, what: string): void {
  if (rule.rule !== name)
    throw new Error(`Australian payroll rules: ${what} is "${rule.rule}", not "${name}"`);
}

/**
 * The row `amount` falls in (the last whose threshold it is over) as `base` plus, or with `sign`
 * -1n minus, its rate for each dollar over the threshold; undefined when it is over none.
 */
function rowAmount(
  amount: bigint,
  rows: readonly AuRateRow[],
  sign: 1n | -1n = 1n,
): Fraction | undefined {
  const row = rows.findLast((each) => amount > cents(each.over));
  if (row === undefined) return undefined;
  const base = row.base === undefined ? 0n : cents(row.base);
  return addFractions(whole(base), percentFraction(amount - cents(row.over), row.rate.value), sign);
}

/** Income tax on the resident rates, before any offset. */
export function residentTax(rules: AuPayrollRules, taxable: bigint): Fraction {
  if (taxable <= cents(rules.incomeTax.taxFreeThreshold)) return whole(0n);
  return rowAmount(taxable, rules.incomeTax.rows) ?? whole(0n);
}

/** The low income tax offset on a taxable income, never below 0. */
export function lowIncomeTaxOffset(rules: AuPayrollRules, taxable: bigint): Fraction {
  const offset = rules.lowIncomeTaxOffset;
  if (taxable <= cents(offset.fullUpTo)) return whole(cents(offset.maximum));
  return atLeastZero(rowAmount(taxable, offset.rows, -1n) ?? whole(0n));
}

/** The compulsory study and training loan repayment on a repayment income. */
export function studyLoanRepayment(rules: AuPayrollRules, income: bigint): Fraction {
  const loans = rules.studyLoans;
  if (income >= cents(loans.top.from)) return percentFraction(income, loans.top.rate.value);
  if (income <= cents(loans.threshold)) return whole(0n);
  return rowAmount(income, loans.rows) ?? whole(0n);
}

const dollars = (minor: bigint): number => Number(minor) / 100;

/**
 * The year's take-home pay and its deductions, and the same per month, fortnight and week. Throws
 * a RangeError on invalid input, and an Error when the rules name a method it does not implement.
 * The take-home pay is negative when the deductions are more than the pay (a salary sacrifice of
 * nearly all of it with a study loan repaid on the whole pay): the caller says so.
 */
export function calculateAuTakeHome(
  rules: AuPayrollRules,
  input: AuTakeHomeInput,
): AuTakeHomeResult {
  const issues = validateAuTakeHome(input);
  if (issues.length > 0) throw inputError("Australian take-home pay", issues);
  expectRule(rules.medicareLevy.lowIncomeReduction, "not-applied", "the low-income reduction");
  expectRule(rules.lowIncomeTaxOffset.limit, "not-below-zero", "the offset's limit");
  expectRule(
    rules.studyLoans.repaymentIncome,
    "taxable-income-plus-reportable-super",
    "repayment income",
  );
  expectRule(rules.superGuarantee.maximum, "can-stop-at-maximum", "the maximum base");
  expectRule(rules.superGuarantee.salarySacrifice, "includes-salary-sacrifice", "super guarantee");
  expectRule(rules.salarySacrifice.taxableIncome, "not-assessable", "salary sacrifice");
  expectRule(rules.salarySacrifice.reportable, "reportable-super-contribution", "salary sacrifice");
  expectRule(rules.payPeriods.week, String(AU_PERIODS_PER_YEAR.week), "weeks a year");
  expectRule(rules.payPeriods.fortnight, String(AU_PERIODS_PER_YEAR.fortnight), "fortnights");
  expectRule(rules.payPeriods.month, "13-weeks-in-3-months", "months");

  const count = BigInt(AU_PERIODS_PER_YEAR[input.per]);
  const gross = BigInt(Math.round(input.pay * 100)) * count;
  const sacrifice = BigInt(Math.round(input.salarySacrifice * 100)) * count;
  const taxable = gross - sacrifice;

  const taxBeforeOffset = residentTax(rules, taxable);
  const offset = lowIncomeTaxOffset(rules, taxable);
  const incomeTax = roundFraction(
    atLeastZero(addFractions(taxBeforeOffset, offset, -1n)),
    CENT_HALF_DOWN,
  );
  const medicareLevy = roundFraction(
    percentFraction(taxable, rules.medicareLevy.rate.value),
    CENT_HALF_DOWN,
  );
  const repaymentIncome = taxable + sacrifice;
  const studyLoan = input.studyLoan
    ? roundFraction(studyLoanRepayment(rules, repaymentIncome), CENT_HALF_DOWN)
    : 0n;

  // Qualifying earnings up to the maximum contribution base: the lesser of the two.
  const sg = rules.superGuarantee;
  const base = cents(sg.maximumContributionBase);
  const superGuarantee = roundFraction(
    percentFraction(gross - above(gross, base), sg.rate.value),
    CENT_HALF_DOWN,
  );

  const amounts: Record<AuDeductionId, bigint> = {
    incomeTax,
    medicareLevy,
    studyLoan,
    salarySacrifice: sacrifice,
  };
  const deductions: Deduction<AuDeductionId>[] = AU_DEDUCTIONS.map((id) => ({
    id,
    amount: amounts[id],
  }));
  const period = (figures: PeriodFigures<AuDeductionId>): AuPeriod => ({
    gross: dollars(figures.gross),
    deductions: Object.fromEntries(
      figures.deductions.map(({ id, amount }) => [id, dollars(amount)]),
    ) as Record<AuDeductionId, number>,
    takeHome: dollars(figures.net),
  });
  const periods = Object.fromEntries(
    AU_PAY_PERIODS.map((each) => [
      each,
      period(perPeriod(gross, deductions, AU_PERIODS_PER_YEAR[each])),
    ]),
  ) as Record<AuPayPeriod, AuPeriod>;

  return {
    gross: dollars(gross),
    taxableIncome: dollars(taxable),
    taxBeforeOffset: dollars(roundFraction(taxBeforeOffset, CENT_HALF_DOWN)),
    lowIncomeTaxOffset: dollars(roundFraction(offset, CENT_HALF_DOWN)),
    repaymentIncome: dollars(repaymentIncome),
    superGuarantee: dollars(superGuarantee),
    concessionalContributions: dollars(superGuarantee + sacrifice),
    takeHome: periods.year.takeHome,
    periods,
  };
}
