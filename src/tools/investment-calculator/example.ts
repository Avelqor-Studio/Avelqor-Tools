import { TIMINGS } from "../../lib/finance/compound";
import { calculateInvestment, type InvestmentInput } from "../../lib/finance/investment";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. Amounts are formatted in
// EXAMPLE_CURRENCY, and an example in another currency is refused. `compare` runs the same inputs
// through the variants the copy talks about: the same plan over `shortYears` (the "in 10 years"
// answer), without the fee, without the yearly increase, and
// the starting amount alone invested at once (`lumpSum`) or in equal monthly parts over the same
// time (`spread`), with nothing else paid in.

const EXAMPLE_CURRENCY = "EUR";

const KEYS = [
  "initialAmount",
  "monthlyContribution",
  "annualReturn",
  "years",
  "months",
  "timing",
  "contributionIncrease",
  "annualFee",
  "inflation",
  "shortYears",
  "currency",
] as const;

const money: Intl.NumberFormatOptions = { style: "currency", currency: EXAMPLE_CURRENCY };
// Percent units (6 means 6 %), so "unit" and not "percent", which would print 600 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

/** The headline figures of a run, the only numbers the copy refers to. */
function headline(input: InvestmentInput) {
  const { finalBalance, realFinalBalance, totalContributions, totalGrowth, feeCost } =
    calculateInvestment(input);
  return { finalBalance, realFinalBalance, totalContributions, totalGrowth, feeCost };
}

const COMPARE = ["short", "noFee", "noIncrease", "lumpSum", "spread"] as const;
const FIGURES = [
  "finalBalance",
  "realFinalBalance",
  "totalContributions",
  "totalGrowth",
  "feeCost",
] as const;

export const example: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "investment calculator", EXAMPLE_CURRENCY);
    read.currency();
    const input: InvestmentInput = {
      initialAmount: read.number("initialAmount"),
      monthlyContribution: read.number("monthlyContribution"),
      annualReturn: read.number("annualReturn"),
      years: read.number("years"),
      months: read.number("months", 0),
      timing: read.choice("timing", TIMINGS),
      contributionIncrease: read.number("contributionIncrease", 0),
      annualFee: read.number("annualFee", 0),
      inflation: read.number("inflation", 0),
    };
    const { yearly: _yearly, ...figures } = calculateInvestment(input);
    const months = input.years * 12 + input.months;
    return {
      ...figures,
      compare: {
        short: headline({ ...input, years: read.number("shortYears"), months: 0 }),
        noFee: headline({ ...input, annualFee: 0 }),
        noIncrease: headline({ ...input, contributionIncrease: 0 }),
        lumpSum: headline({ ...input, monthlyContribution: 0, contributionIncrease: 0 }),
        spread: headline({
          ...input,
          initialAmount: 0,
          monthlyContribution: input.initialAmount / months,
          contributionIncrease: 0,
        }),
      },
    };
  },
  formats: {
    "example.initialAmount": money,
    "example.monthlyContribution": money,
    "example.annualReturn": percent,
    "example.contributionIncrease": percent,
    "example.annualFee": percent,
    "example.inflation": percent,
    ...Object.fromEntries(FIGURES.map((key) => [`result.${key}`, money])),
    ...Object.fromEntries(
      COMPARE.flatMap((name) => FIGURES.map((key) => [`result.compare.${name}.${key}`, money])),
    ),
  },
};
