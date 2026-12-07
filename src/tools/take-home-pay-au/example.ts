// The Australian take-home pay page's worked example: the page shows the figures of the
// frontmatter `example`, so no number in the copy is typed by hand. The model runs on the stored
// rules for the example (the calculator's defaults), the same pay with a study loan, and the same
// pay with a salary sacrifice; every rate, threshold, date and source in the copy is read from the
// rules here too, so the copy can't drift from the data. Build only.
import rulesJson from "../../data/payroll/au.json";
import type { AuPayrollRules, AuRateRow } from "../../data/payroll/au-schema";
import { payrollSources } from "../../data/payroll/sources";
import { t } from "../../i18n";
import { AU_MAX_PAY, AU_PAY_PERIODS, type AuTakeHomeInput } from "../../lib/payroll/au-input";
import { calculate } from "../../lib/payroll/au-loaded";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";
import { DEFAULTS, longDate } from "./take-home-tool";

const rules = rulesJson as AuPayrollRules;

const KEYS = ["pay", "per", "studyLoan", "salarySacrifice", "currency"] as const;

/** The salary sacrifice the copy's example uses, a year: a round figure, an input. */
const SACRIFICE_EXAMPLE = 5_000;

const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/**
 * "au-resident-rates" → "residentRates", "au-schedule-1-formulas" → "scheduleOneFormulas":
 * placeholder paths take letters only.
 */
const pathKey = (id: string) =>
  id
    .replace(/^au-/, "")
    .split("-")
    .map((word) => (/^\d$/.test(word) ? (DIGITS[Number(word)] ?? word) : word))
    .map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join("");

const num = (value: string) => Number(value);

/** Placeholder keys of rows: placeholder paths take letters only. */
const ROW_KEYS = ["one", "two", "three", "four"] as const;

const rowsOf = (rows: readonly AuRateRow[]) =>
  Object.fromEntries(
    rows.map((row, index) => [
      ROW_KEYS[index],
      {
        over: num(row.over.value),
        base: row.base ? num(row.base.value) : 0,
        rate: num(row.rate.value),
      },
    ]),
  );

/** A difference in dollars to the cent, which the copy words as a fall: the build fails if not. */
function positive(value: number, what: string): number {
  const rounded = Math.round(value * 100) / 100;
  if (!(rounded > 0))
    throw new Error(`the copy says ${what} is lower, but the difference is ${rounded}`);
  return rounded;
}

function compute(inputs: Parameters<ToolExample["compute"]>[0]) {
  const read = exampleReader(inputs, KEYS, "Australian take-home pay calculator", "AUD");
  read.currency();
  const input: AuTakeHomeInput = {
    pay: read.number("pay"),
    per: read.choice("per", AU_PAY_PERIODS),
    studyLoan: inputs["studyLoan"] === true,
    salarySacrifice: read.number("salarySacrifice"),
  };
  for (const key of Object.keys(DEFAULTS) as (keyof AuTakeHomeInput)[])
    if (input[key] !== DEFAULTS[key])
      throw new Error(`example input "${key}" must be the calculator's default`);
  if (input.per !== "year") throw new Error('example input "per" must be "year"');

  const result = calculate(input);
  const loan = calculate({ ...input, studyLoan: true });
  const sacrifice = calculate({ ...input, salarySacrifice: SACRIFICE_EXAMPLE });

  const { incomeTax, lowIncomeTaxOffset: offset, studyLoans, medicareLevy } = rules;
  const { superGuarantee, salarySacrifice } = rules;
  // The copy says the example pay gets no low income tax offset and is above the Medicare
  // low-income thresholds, and that a study loan repayment applies on it: the build fails if not.
  if (result.lowIncomeTaxOffset !== 0)
    throw new Error("the copy says the example pay gets no low income tax offset");
  if (result.taxableIncome < num(medicareLevy.withholdingReducedBelow.value))
    throw new Error("the copy says the example pay is above the Medicare low-income thresholds");
  const yearOf = (each: typeof result) => each.periods.year;
  const repayment = yearOf(loan).deductions.studyLoan;
  if (!(repayment > 0)) throw new Error("the copy says the example pay repays a study loan");
  const lowIncomeYear = /^In (\d{4}–\d{2}),/.exec(medicareLevy.lowIncomeReduction.excerpt)?.[1];
  if (lowIncomeYear === undefined || lowIncomeYear === rules.taxYear.label)
    throw new Error("the copy says the low-income thresholds are for another year");

  const periods = Object.fromEntries(
    AU_PAY_PERIODS.map((period) => {
      const { gross, deductions, takeHome } = result.periods[period];
      return [period, { gross, ...deductions, takeHome }];
    }),
  );
  const sources = Object.fromEntries(
    payrollSources(rules).map((source) => [
      pathKey(source.id),
      {
        authority: source.authority,
        title: source.title,
        checked: longDate(source.checked, "en"),
      },
    ]),
  );
  const before = yearOf(result).deductions;
  const after = yearOf(sacrifice).deductions;

  return {
    incomeYear: {
      label: rules.taxYear.label,
      from: longDate(rules.taxYear.from, "en"),
      to: longDate(rules.taxYear.to, "en"),
    },
    // The example repays no loan: the calculator's word for none.
    studyLoan: t("th.studentLoan.none"),
    ...periods,
    taxable: result.taxableIncome,
    tax: { free: num(incomeTax.taxFreeThreshold.value), ...rowsOf(incomeTax.rows) },
    medicare: {
      rate: num(medicareLevy.rate.value),
      none: num(medicareLevy.withholdingNoLevyUpTo.value),
      below: num(medicareLevy.withholdingReducedBelow.value),
      publishedFor: lowIncomeYear,
    },
    offset: {
      maximum: num(offset.maximum.value),
      fullUpTo: num(offset.fullUpTo.value),
      ...rowsOf(offset.rows),
      endsAt: num(offset.endsAt.value),
    },
    loans: {
      threshold: num(studyLoans.threshold.value),
      ...rowsOf(studyLoans.rows),
      topFrom: num(studyLoans.top.from.value),
      topRate: num(studyLoans.top.rate.value),
      repayment,
      takeHome: loan.takeHome,
      repaymentIncome: loan.repaymentIncome,
    },
    super: {
      rate: num(superGuarantee.rate.value),
      amount: result.superGuarantee,
      base: num(superGuarantee.maximumContributionBase.value),
      cap: num(salarySacrifice.concessionalCap.value),
    },
    sacrifice: {
      amount: SACRIFICE_EXAMPLE,
      taxable: sacrifice.taxableIncome,
      incomeTax: after.incomeTax,
      medicareLevy: after.medicareLevy,
      takeHome: sacrifice.takeHome,
      // What the sacrifice saves in tax and levy, and what it costs in take-home pay.
      saved: positive(
        before.incomeTax + before.medicareLevy - after.incomeTax - after.medicareLevy,
        "the tax and levy with a salary sacrifice",
      ),
      cost: positive(result.takeHome - sacrifice.takeHome, "the take-home pay with a sacrifice"),
      contributions: sacrifice.concessionalContributions,
    },
    sources,
    maxPay: AU_MAX_PAY,
  };
}

const money: Intl.NumberFormatOptions = { style: "currency", currency: "AUD" };
/** Whole dollars: thresholds, caps and the example's pay, all whole in the rules. */
const dollars: Intl.NumberFormatOptions = {
  style: "currency",
  currency: "AUD",
  maximumFractionDigits: 0,
};
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
};

const periodMoney = AU_PAY_PERIODS.flatMap((period) =>
  ["gross", "incomeTax", "medicareLevy", "studyLoan", "salarySacrifice", "takeHome"].map(
    (key) => [`result.${period}.${key}`, money] as const,
  ),
);
const rowFormats = (path: string, count: number) =>
  ROW_KEYS.slice(0, count).flatMap((key) => [
    [`result.${path}.${key}.over`, dollars] as const,
    [`result.${path}.${key}.base`, dollars] as const,
    [`result.${path}.${key}.rate`, percent] as const,
  ]);

export const example: ToolExample = {
  compute,
  formats: Object.fromEntries([
    ["example.pay", dollars],
    ["example.salarySacrifice", money],
    ...periodMoney,
    ["result.taxable", money],
    ["result.tax.free", dollars],
    ...rowFormats("tax", rules.incomeTax.rows.length),
    ["result.medicare.rate", percent],
    ["result.medicare.none", dollars],
    ["result.medicare.below", dollars],
    ["result.offset.maximum", dollars],
    ["result.offset.fullUpTo", dollars],
    ...rowFormats("offset", rules.lowIncomeTaxOffset.rows.length),
    ["result.offset.endsAt", dollars],
    ["result.loans.threshold", dollars],
    ...rowFormats("loans", rules.studyLoans.rows.length),
    ["result.loans.topFrom", dollars],
    ["result.loans.topRate", percent],
    ["result.loans.repayment", money],
    ["result.loans.takeHome", money],
    ["result.loans.repaymentIncome", money],
    ["result.super.rate", percent],
    ["result.super.amount", money],
    ["result.super.base", dollars],
    ["result.super.cap", dollars],
    ["result.sacrifice.amount", dollars],
    ["result.sacrifice.taxable", money],
    ["result.sacrifice.incomeTax", money],
    ["result.sacrifice.medicareLevy", money],
    ["result.sacrifice.takeHome", money],
    ["result.sacrifice.saved", money],
    ["result.sacrifice.cost", money],
    ["result.sacrifice.contributions", money],
    ["result.maxPay", money],
  ]),
};
