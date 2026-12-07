// The UK take-home pay page's worked example: the page shows the figures of the frontmatter
// `example`, so no number in the copy is typed by hand. The model runs on the stored rules for the
// example (the calculator's defaults), the same pay in Scotland, and the same pay with a pension
// contribution; every rate, threshold, date and source in the copy is read from the rules here too,
// so the copy can't drift from the data. Build only.
import rulesJson from "../../data/payroll/gb.json";
import type { UkLoanPlan, UkPayrollRules } from "../../data/payroll/schema";
import { t } from "../../i18n";
import {
  MAX_PAY,
  PAY_PERIODS,
  PENSION_METHODS,
  STUDENT_LOANS,
  UK_REGIONS,
  type UkTakeHomeInput,
} from "../../lib/payroll/uk-input";
import { calculate } from "../../lib/payroll/uk-loaded";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";
import { rulesSources } from "./island-data";
import { DEFAULTS, longDate } from "./take-home-tool";

const rules = rulesJson as UkPayrollRules;

const KEYS = [
  "pay",
  "per",
  "region",
  "studentLoan",
  "postgraduateLoan",
  "pensionPercent",
  "pensionMethod",
  "currency",
] as const;

/** The pension percentage the copy's pension example uses: a common workplace figure, an input. */
const PENSION_EXAMPLE = 5;

/** "gb-employer-rates" → "employerRates": placeholder paths take letters only. */
const pathKey = (id: string) =>
  id.replace(/^gb-/, "").replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const num = (value: string) => Number(value);

/** Placeholder keys of the loan plans: placeholder paths take letters only. */
const LOAN_KEYS: Readonly<Record<UkLoanPlan, string>> = {
  "plan-1": "planOne",
  "plan-2": "planTwo",
  "plan-4": "planFour",
  "plan-5": "planFive",
  postgraduate: "postgraduate",
};

/** A difference in pounds to the penny, which the copy words as a fall: the build fails if not. */
function positive(value: number, what: string): number {
  const rounded = Math.round(value * 100) / 100;
  if (!(rounded > 0))
    throw new Error(`the copy says ${what} is lower, but the difference is ${rounded}`);
  return rounded;
}

function region(id: string) {
  const found = rules.incomeTax.regions.find((other) => other.id === id);
  if (!found) throw new Error(`the UK payroll rules have no region "${id}"`);
  return found;
}

/** The income at which the taper has taken the whole standard allowance away. */
function zeroAt(): number {
  const { above, lose, per } = rules.incomeTax.taper;
  const allowance = num(region("england-ni").personalAllowance.value);
  return num(above.value) + (allowance / num(lose.value)) * num(per.value);
}

/**
 * A region's bands as gross pay, as GOV.UK's public pages write them: the band's limit on taxable
 * income plus the standard allowance, except a limit where the taper has taken the whole allowance
 * away, which is the same figure on both. The top band has no limit (0).
 */
function bands(id: string) {
  const { personalAllowance, bands: list } = region(id);
  const allowance = num(personalAllowance.value);
  const end = zeroAt();
  return Object.fromEntries(
    list.map((band) => {
      const limit = band.upTo ? num(band.upTo.value) : 0;
      return [
        band.id,
        {
          rate: num(band.rate.value),
          upTo: limit === 0 || limit === end ? limit : allowance + limit,
        },
      ];
    }),
  );
}

const sameBands = (a: string, b: string) =>
  JSON.stringify(region(a).bands.map((band) => [band.rate.value, band.upTo?.value])) ===
    JSON.stringify(region(b).bands.map((band) => [band.rate.value, band.upTo?.value])) &&
  region(a).personalAllowance.value === region(b).personalAllowance.value;

function compute(inputs: Parameters<ToolExample["compute"]>[0]) {
  const read = exampleReader(inputs, KEYS, "UK take-home pay calculator", "GBP");
  read.currency();
  const input: UkTakeHomeInput = {
    pay: read.number("pay"),
    per: read.choice("per", PAY_PERIODS),
    region: read.choice("region", UK_REGIONS),
    studentLoan: read.choice("studentLoan", STUDENT_LOANS),
    postgraduateLoan: inputs["postgraduateLoan"] === true,
    pensionPercent: read.number("pensionPercent"),
    pensionMethod: read.choice("pensionMethod", PENSION_METHODS),
  };
  for (const key of Object.keys(DEFAULTS) as (keyof UkTakeHomeInput)[])
    if (input[key] !== DEFAULTS[key])
      throw new Error(`example input "${key}" must be the calculator's default`);
  if (input.region !== "england-ni") throw new Error('example input "region" must be "england-ni"');

  // The copy says Wales uses England and Northern Ireland's bands this year: the build fails if not.
  if (!sameBands("wales", "england-ni"))
    throw new Error(
      "the copy says Wales has England and Northern Ireland's bands; the rules differ",
    );

  const result = calculate(input);
  const scotland = calculate({ ...input, region: "scotland" });
  const netPay = calculate({ ...input, pensionPercent: PENSION_EXAMPLE, pensionMethod: "net-pay" });
  const atSource = calculate({
    ...input,
    pensionPercent: PENSION_EXAMPLE,
    pensionMethod: "relief-at-source",
  });
  // The copy says relief at source leaves the Income Tax as it is, and that both methods cost the
  // same take-home pay on this pay: the build fails if not.
  if (atSource.periods.year.deductions.incomeTax !== result.periods.year.deductions.incomeTax)
    throw new Error("the copy says relief at source does not lower Income Tax; the model differs");
  const cost = positive(result.takeHome - netPay.takeHome, "the pension's cost");
  if (positive(result.takeHome - atSource.takeHome, "the pension's cost") !== cost)
    throw new Error("the copy says both pension methods cost the same; the model differs");

  const periods = Object.fromEntries(
    PAY_PERIODS.map((period) => {
      const { gross, deductions, takeHome } = result.periods[period];
      return [period, { gross, ...deductions, takeHome }];
    }),
  );
  const { taper } = rules.incomeTax;
  const ni = rules.nationalInsurance;
  const loans = Object.fromEntries(
    rules.studentLoans.plans.map((plan) => [
      LOAN_KEYS[plan.id],
      { threshold: num(plan.threshold.value), rate: num(plan.rate.value) },
    ]),
  );
  const sources = Object.fromEntries(
    rulesSources(rules).map((source) => [
      pathKey(source.id),
      {
        authority: source.authority,
        title: source.title,
        checked: longDate(source.checked, "en"),
      },
    ]),
  );

  return {
    region: t(`th.region.${input.region}`),
    studentLoan: t(`th.studentLoan.${input.studentLoan}`),
    taxYear: {
      label: rules.taxYear.label,
      from: longDate(rules.taxYear.from, "en"),
      to: longDate(rules.taxYear.to, "en"),
    },
    ...periods,
    allowance: result.personalAllowance,
    taxable: result.taxableIncome,
    niFrom: num(ni.primaryThreshold.value),
    niUpTo: num(ni.upperEarningsLimit.value),
    niMain: num(ni.mainRate.value),
    niUpper: num(ni.upperRate.value),
    niOnPay: result.gross - num(ni.primaryThreshold.value),
    taper: {
      above: num(taper.above.value),
      lose: num(taper.lose.value),
      per: num(taper.per.value),
      zeroAt: zeroAt(),
    },
    england: bands("england-ni"),
    scottish: bands("scotland"),
    scotland: {
      tax: scotland.periods.year.deductions.incomeTax,
      takeHome: scotland.takeHome,
      // The copy says Scotland's take-home pay is lower on this pay: the build fails if not.
      less: positive(result.takeHome - scotland.takeHome, "Scotland's take-home pay"),
    },
    pension: {
      percent: PENSION_EXAMPLE,
      contribution: netPay.pensionContribution,
      netPayTax: netPay.periods.year.deductions.incomeTax,
      netPayTakeHome: netPay.takeHome,
      relief: atSource.pensionRelief,
      fromPay: atSource.periods.year.deductions.pension,
      reliefRate: num(rules.pension.reliefAtSourceRate.value),
      // What the contribution costs in take-home pay, either method.
      cost,
    },
    loans,
    sources,
    maxPay: MAX_PAY,
  };
}

const money: Intl.NumberFormatOptions = { style: "currency", currency: "GBP" };
/** Whole pounds: thresholds and limits, all whole in the rules. */
const pounds: Intl.NumberFormatOptions = {
  style: "currency",
  currency: "GBP",
  maximumFractionDigits: 0,
};
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
};

const periodMoney = PAY_PERIODS.flatMap((period) =>
  [
    "gross",
    "incomeTax",
    "nationalInsurance",
    "studentLoan",
    "postgraduateLoan",
    "pension",
    "takeHome",
  ].map((key) => [`result.${period}.${key}`, money] as const),
);
const bandFormats = (path: string, ids: readonly string[]) =>
  ids.flatMap((id) => [
    [`result.${path}.${id}.rate`, percent] as const,
    [`result.${path}.${id}.upTo`, pounds] as const,
  ]);

export const example: ToolExample = {
  compute,
  formats: Object.fromEntries([
    ["example.pay", money],
    ["example.pensionPercent", percent],
    ...periodMoney,
    ["result.allowance", money],
    ["result.taxable", money],
    ["result.niFrom", pounds],
    ["result.niUpTo", pounds],
    ["result.niMain", percent],
    ["result.niUpper", percent],
    ["result.niOnPay", money],
    ["result.taper.above", pounds],
    ["result.taper.lose", pounds],
    ["result.taper.per", pounds],
    ["result.taper.zeroAt", pounds],
    ...bandFormats("england", ["basic", "higher", "additional"]),
    ...bandFormats("scottish", ["starter", "basic", "intermediate", "higher", "advanced", "top"]),
    ["result.scotland.tax", money],
    ["result.scotland.takeHome", money],
    ["result.scotland.less", money],
    ["result.pension.percent", percent],
    ["result.pension.contribution", money],
    ["result.pension.netPayTax", money],
    ["result.pension.netPayTakeHome", money],
    ["result.pension.relief", money],
    ["result.pension.fromPay", money],
    ["result.pension.reliefRate", percent],
    ["result.pension.cost", money],
    ...Object.values(LOAN_KEYS).flatMap((id) => [
      [`result.loans.${id}.threshold`, pounds] as const,
      [`result.loans.${id}.rate`, percent] as const,
    ]),
    ["result.maxPay", money],
  ]),
};
