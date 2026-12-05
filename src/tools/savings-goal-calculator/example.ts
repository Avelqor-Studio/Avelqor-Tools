import { contentFormatters, i18nConfig, t } from "../../i18n";
import { COMPOUNDING, type Compounding, TIMINGS } from "../../lib/finance/compound";
import { calculateSavingsGoal, type SavingsGoalInput } from "../../lib/finance/savings-goal";
import { duration } from "../compound-interest/growth-tool";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`,
// so no number in the copy is typed by hand. Amounts are formatted in
// EXAMPLE_CURRENCY, and an example in another currency is refused. The main run is "how much a
// month" over `years` and `months`; `compare.noInterest` is the same goal at 0 %, and
// `compare.time` is "how long" at `monthlyAmount` a month, written as the island writes it.

const EXAMPLE_CURRENCY = "GBP";

const KEYS = [
  "goal",
  "currentSavings",
  "annualRate",
  "compounding",
  "years",
  "months",
  "monthlyAmount",
  "timing",
  "currency",
] as const;

const money: Intl.NumberFormatOptions = { style: "currency", currency: EXAMPLE_CURRENCY };
// Percent units (4 means 4 %), so "unit" and not "percent", which would print 400 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

const locale = i18nConfig.defaultLocale;
const number = contentFormatters(locale).number();

function figures(input: SavingsGoalInput) {
  const { yearly: _yearly, months, ...amounts } = calculateSavingsGoal(input);
  return {
    ...amounts,
    weekly: (amounts.monthlyAmount * 12) / 52,
    time:
      months === null
        ? t("sg.timeToGoal.never", {}, locale)
        : duration(months, locale, number.format),
  };
}

const AMOUNTS = [
  "monthlyAmount",
  "weekly",
  "finalBalance",
  "totalContributions",
  "totalInterest",
] as const;

export const example: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "savings goal calculator", EXAMPLE_CURRENCY);
    const input: SavingsGoalInput = {
      mode: "monthly",
      goal: read.number("goal"),
      currentSavings: read.number("currentSavings", 0),
      annualRate: read.number("annualRate"),
      compounding: read.choice("compounding", Object.keys(COMPOUNDING) as Compounding[]),
      years: read.number("years"),
      months: read.number("months", 0),
      monthlyAmount: read.number("monthlyAmount"),
      timing: read.choice("timing", TIMINGS),
      currency: read.currency(),
    };
    return {
      ...figures(input),
      compare: {
        noInterest: figures({ ...input, annualRate: 0 }),
        time: figures({ ...input, mode: "time" }),
      },
    };
  },
  formats: {
    "example.goal": money,
    "example.currentSavings": money,
    "example.monthlyAmount": money,
    "example.annualRate": percent,
    ...Object.fromEntries(AMOUNTS.map((key) => [`result.${key}`, money])),
    ...Object.fromEntries(
      ["noInterest", "time"].flatMap((name) =>
        AMOUNTS.map((key) => [`result.compare.${name}.${key}`, money]),
      ),
    ),
  },
};
