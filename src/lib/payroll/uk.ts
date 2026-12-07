// UK take-home pay for an employee, from the UK payroll rules (src/data/payroll/gb.json): Income
// Tax with the Personal Allowance and its taper, employee Class 1 National Insurance (category A),
// student and postgraduate loan repayments, and a pension contribution taken before tax (net pay)
// or after tax (relief at source). Pure: no DOM, no I/O.
//
// Worked on the year, as one steady salary: the yearly pay, each yearly deduction, then the month
// (÷ 12) and the week (÷ 52). Amounts are whole pence (BigInt).
// - Pension: the percentage of gross pay, to the nearest penny (an exact half down). Net pay: all of
//   it comes off pay before Income Tax and not before National Insurance or loan repayments.
//   Relief at source: it comes out of pay after tax, less the basic-rate relief the scheme adds.
// - Personal Allowance: down by `lose` for every whole `per` of income above `above`, never below 0;
//   income is gross pay less a net pay contribution.
// - Income Tax: on income above the allowance, band by band, summed exactly and rounded once to the
//   nearest penny (an exact half down, as National Insurance).
// - National Insurance: on gross pay, nothing below the primary threshold, the main rate up to the
//   upper earnings limit, the upper rate above it; rounded as the rules say.
// - Loans: the rate on gross pay above the plan's threshold, rounded down to whole pounds as the
//   rules say. The take-home pay is gross pay minus every deduction, so the lines add up exactly.

import type { Figure, Rule, UkLoanPlan, UkPayrollRules, UkRegion } from "../../data/payroll/schema";
import { inputError } from "../finance/rules";
import {
  above,
  type Band,
  bandTax,
  type Deduction,
  type PeriodFigures,
  percentOf,
  perPeriod,
  type Rounding,
} from "./core";
import {
  type DeductionId,
  PAY_PERIODS,
  type PayPeriod,
  PERIODS_PER_YEAR,
  type UkPeriod,
  type UkTakeHomeInput,
  type UkTakeHomeResult,
  validateUkTakeHome,
} from "./uk-input";

const PENNY_HALF_DOWN: Rounding = { mode: "half-down", step: 1n };

/** A money Figure in pence. */
const pence = (figure: Figure): bigint => {
  const [whole = "0", decimals = ""] = figure.value.split(".");
  return BigInt(whole) * 100n + BigInt(decimals.padEnd(2, "0") || "0");
};

/** The rule's name, or the model refuses rules it does not implement. */
function expectRule(rule: Rule, name: string, what: string): void {
  if (rule.rule !== name)
    throw new Error(`UK payroll rules: ${what} is "${rule.rule}", not "${name}"`);
}

/** A typed percentage as a percent string: 5 → "5", 5.5 → "5.5". */
const percentText = (value: number): string => value.toFixed(2).replace(/\.?0+$/, "") || "0";

const pounds = (minor: bigint): number => Number(minor) / 100;

function regionRules(rules: UkPayrollRules, region: UkRegion) {
  const found = rules.incomeTax.regions.find((each) => each.id === region);
  if (!found) throw new Error(`UK payroll rules: no region "${region}"`);
  return found;
}

function loanRules(rules: UkPayrollRules, plan: UkLoanPlan) {
  const found = rules.studentLoans.plans.find((each) => each.id === plan);
  if (!found) throw new Error(`UK payroll rules: no loan plan "${plan}"`);
  return found;
}

/**
 * The year's take-home pay and its deductions, and the same per month and per week. Throws a
 * RangeError on invalid input, and an Error when the rules name a method it does not implement.
 * The take-home pay is negative when the deductions are more than the pay (a pension of nearly all
 * of it): the caller says so.
 */
export function calculateUkTakeHome(
  rules: UkPayrollRules,
  input: UkTakeHomeInput,
): UkTakeHomeResult {
  const issues = validateUkTakeHome(input);
  if (issues.length > 0) throw inputError("UK take-home pay", issues);
  expectRule(rules.incomeTax.netPayPension, "before-tax", "a net pay pension for Income Tax");
  expectRule(rules.nationalInsurance.netPayPension, "not-deducted", "a net pay pension for NI");
  expectRule(rules.nationalInsurance.rounding, "nearest-penny-half-down", "NI rounding");
  expectRule(rules.studentLoans.earnings, "gross-pay", "loan earnings");
  expectRule(rules.studentLoans.rounding, "down-to-pound", "loan rounding");
  expectRule(rules.pension.reliefAtSource, "after-tax", "relief at source");

  const gross = BigInt(Math.round(input.pay * 100)) * BigInt(PERIODS_PER_YEAR[input.per]);

  // Pension.
  const contribution = percentOf(gross, percentText(input.pensionPercent), PENNY_HALF_DOWN);
  const netPay = input.pensionMethod === "net-pay";
  const relief = netPay
    ? 0n
    : percentOf(contribution, rules.pension.reliefAtSourceRate.value, PENNY_HALF_DOWN);
  const pension = contribution - relief;

  // Income Tax.
  const region = regionRules(rules, input.region);
  const taxedPay = netPay ? gross - contribution : gross;
  const { taper } = rules.incomeTax;
  const steps = above(taxedPay, pence(taper.above)) / pence(taper.per);
  const allowance = above(pence(region.personalAllowance), steps * pence(taper.lose));
  const taxable = above(taxedPay, allowance);
  const bands: Band[] = region.bands.map((band) => ({
    rate: band.rate.value,
    ...(band.upTo === undefined ? {} : { upTo: pence(band.upTo) }),
  }));
  const income = bandTax(taxable, bands, PENNY_HALF_DOWN);

  // National Insurance, on gross pay.
  const ni = rules.nationalInsurance;
  const nationalInsurance = bandTax(
    gross,
    [
      { rate: "0", upTo: pence(ni.primaryThreshold) },
      { rate: ni.mainRate.value, upTo: pence(ni.upperEarningsLimit) },
      { rate: ni.upperRate.value },
    ],
    PENNY_HALF_DOWN,
  ).tax;

  // Loans, on gross pay, down to whole pounds.
  const repay = (plan: UkLoanPlan): bigint => {
    const { threshold, rate } = loanRules(rules, plan);
    return percentOf(above(gross, pence(threshold)), rate.value, { mode: "down", step: 100n });
  };
  const studentLoan = input.studentLoan === "none" ? 0n : repay(input.studentLoan);
  const postgraduateLoan = input.postgraduateLoan ? repay("postgraduate") : 0n;

  const deductions: Deduction<DeductionId>[] = [
    { id: "incomeTax", amount: income.tax },
    { id: "nationalInsurance", amount: nationalInsurance },
    { id: "studentLoan", amount: studentLoan },
    { id: "postgraduateLoan", amount: postgraduateLoan },
    { id: "pension", amount: pension },
  ];
  const period = (figures: PeriodFigures<DeductionId>): UkPeriod => ({
    gross: pounds(figures.gross),
    deductions: Object.fromEntries(
      figures.deductions.map(({ id, amount }) => [id, pounds(amount)]),
    ) as Record<DeductionId, number>,
    takeHome: pounds(figures.net),
  });
  const periods = Object.fromEntries(
    PAY_PERIODS.map((each) => [each, period(perPeriod(gross, deductions, PERIODS_PER_YEAR[each]))]),
  ) as Record<PayPeriod, UkPeriod>;

  return {
    gross: pounds(gross),
    pensionContribution: pounds(contribution),
    pensionRelief: pounds(relief),
    taxedPay: pounds(taxedPay),
    personalAllowance: pounds(allowance),
    taxableIncome: pounds(taxable),
    bands: region.bands.map((band, index) => ({
      id: band.id,
      rate: band.rate.value,
      amount: pounds(income.parts[index] ?? 0n),
    })),
    takeHome: periods.year.takeHome,
    periods,
  };
}
