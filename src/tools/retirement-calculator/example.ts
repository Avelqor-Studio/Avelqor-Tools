import { contentFormatters, i18nConfig, t } from "../../i18n";
import {
  type Age,
  calculateRetirement,
  type RetirementInput,
  type RetirementResult,
} from "../../lib/finance/retirement";
import { duration } from "../compound-interest/growth-tool";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. Amounts are formatted in
// EXAMPLE_CURRENCY, and an example in another currency is refused. `compare.early` runs the same
// plan with `earlyRetirementAge` (the "Can I retire at …" answer); `compare.noInflation` runs it
// with the inflation rate at 0 (the inflation answer). Ages are written as the island writes them.

const EXAMPLE_CURRENCY = "USD";

const KEYS = [
  "currentAge",
  "retirementAge",
  "planUntilAge",
  "currentSavings",
  "monthlyContribution",
  "returnBefore",
  "returnAfter",
  "inflation",
  "desiredIncome",
  "otherIncome",
  "earlyRetirementAge",
  "currency",
] as const;

const money: Intl.NumberFormatOptions = { style: "currency", currency: EXAMPLE_CURRENCY };
// Percent units (6 means 6 %), so "unit" and not "percent", which would print 600 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

const locale = i18nConfig.defaultLocale;
const number = contentFormatters(locale).number();
const ageText = (age: Age | null) =>
  age === null
    ? t("rt.runOutAge.never", {}, locale)
    : duration(age.years * 12 + age.months, locale, number.format);

/** The figures the copy refers to, with the ages as text. */
function figures(input: RetirementInput) {
  const result: RetirementResult = calculateRetirement(input);
  const { yearly: _yearly, runOutAge, extraMonthly, ...amounts } = result;
  return {
    ...amounts,
    extraMonthly: extraMonthly ?? 0,
    monthlyNeeded: input.monthlyContribution + (extraMonthly ?? 0),
    runOutAge: ageText(runOutAge),
  };
}

const AMOUNTS = [
  "savingsAtRetirement",
  "savingsAtRetirementNominal",
  "totalPaidIn",
  "monthlyWithdrawal",
  "neededAtRetirement",
  "gap",
  "surplus",
  "extraMonthly",
  "monthlyNeeded",
] as const;

export const example: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "retirement calculator", EXAMPLE_CURRENCY);
    const input: RetirementInput = {
      currentAge: read.number("currentAge"),
      retirementAge: read.number("retirementAge"),
      planUntilAge: read.number("planUntilAge"),
      currentSavings: read.number("currentSavings", 0),
      monthlyContribution: read.number("monthlyContribution", 0),
      returnBefore: read.number("returnBefore"),
      returnAfter: read.number("returnAfter"),
      inflation: read.number("inflation", 0),
      desiredIncome: read.number("desiredIncome"),
      otherIncome: read.number("otherIncome", 0),
      currency: read.currency(),
    };
    return {
      ...figures(input),
      compare: {
        early: figures({ ...input, retirementAge: read.number("earlyRetirementAge") }),
        noInflation: figures({ ...input, inflation: 0 }),
      },
    };
  },
  formats: {
    "example.currentSavings": money,
    "example.monthlyContribution": money,
    "example.desiredIncome": money,
    "example.otherIncome": money,
    "example.returnBefore": percent,
    "example.returnAfter": percent,
    "example.inflation": percent,
    ...Object.fromEntries(AMOUNTS.map((key) => [`result.${key}`, money])),
    ...Object.fromEntries(
      ["early", "noInflation"].flatMap((name) =>
        AMOUNTS.map((key) => [`result.compare.${name}.${key}`, money]),
      ),
    ),
  },
};
