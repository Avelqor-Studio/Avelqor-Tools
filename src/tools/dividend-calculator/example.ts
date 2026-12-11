import {
  calculateDividend,
  type DividendInput,
  type DividendResult,
  FREQUENCIES,
} from "../../lib/finance/dividend";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example: the page shows the figures of the frontmatter `example`, so no number in the
// copy is typed by hand. Amounts are formatted in EXAMPLE_CURRENCY, and an example in another
// currency is refused. `compare` runs the same inputs through the variants the copy talks about:
// the dividends taken as cash (`cash`), paid monthly (`monthly`), and with no dividend growth
// (`flat`). `yieldFromPrice` is the yield of `dividendPerShare` on `sharePrice`, and `needed` the
// amount that pays `targetMonthly` a month at the example's yield, before tax.

const EXAMPLE_CURRENCY = "USD";

const KEYS = [
  "initialAmount",
  "monthlyContribution",
  "dividendYield",
  "dividendGrowth",
  "priceGrowth",
  "years",
  "frequency",
  "sharePrice",
  "dividendPerShare",
  "targetMonthly",
  "currency",
] as const;

const money: Intl.NumberFormatOptions = { style: "currency", currency: EXAMPLE_CURRENCY };
// Percent units (4 means 4 %), so "unit" and not "percent", which would print 400 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
};

const FIGURES = [
  "finalValue",
  "holdingValue",
  "cashDividends",
  "totalInvested",
  "totalDividends",
  "finalYearDividends",
  "reinvestDifference",
] as const;
const COMPARE = ["cash", "monthly", "flat"] as const;

/** The money figures of a run and its yield on cost, the only numbers the copy refers to. */
function headline(result: DividendResult) {
  const { yearly: _yearly, totalTax: _tax, reinvestedValue, cashValue, ...figures } = result;
  // The difference of the two values as the copy shows them (to the cent), so a reader who
  // subtracts them gets the same figure.
  const cents = (value: number) => Math.round(value * 100);
  return {
    ...figures,
    reinvestDifference: (cents(reinvestedValue) - cents(cashValue)) / 100,
    monthlyIncome: result.finalYearDividends / 12,
  };
}

export const example: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "dividend calculator", EXAMPLE_CURRENCY);
    read.currency();
    const input: DividendInput = {
      initialAmount: read.number("initialAmount"),
      monthlyContribution: read.number("monthlyContribution"),
      dividendYield: read.number("dividendYield"),
      dividendGrowth: read.number("dividendGrowth"),
      priceGrowth: read.number("priceGrowth"),
      years: read.number("years"),
      frequency: read.choice("frequency", Object.keys(FREQUENCIES) as DividendInput["frequency"][]),
      reinvest: true,
      dividendTax: 0,
    };
    const sharePrice = read.number("sharePrice");
    const dividendPerShare = read.number("dividendPerShare");
    if (input.frequency === "monthly") {
      throw new Error("dividend calculator: the example compares its frequency with monthly");
    }
    const compare = {
      cash: headline(calculateDividend({ ...input, reinvest: false })),
      monthly: headline(calculateDividend({ ...input, frequency: "monthly" })),
      flat: headline(calculateDividend({ ...input, dividendGrowth: 0 })),
    };
    return {
      ...headline(calculateDividend(input)),
      yieldFromPrice: (dividendPerShare / sharePrice) * 100,
      needed: (read.number("targetMonthly") * 12 * 100) / input.dividendYield,
      startIncome: (input.initialAmount * input.dividendYield) / 100,
      compare,
    };
  },
  formats: {
    "example.initialAmount": money,
    "example.monthlyContribution": money,
    "example.sharePrice": money,
    "example.dividendPerShare": money,
    "example.targetMonthly": money,
    "example.dividendYield": percent,
    "example.dividendGrowth": percent,
    "example.priceGrowth": percent,
    "result.yieldOnCost": percent,
    "result.yieldFromPrice": percent,
    "result.needed": money,
    "result.startIncome": money,
    "result.monthlyIncome": money,
    ...Object.fromEntries(FIGURES.map((key) => [`result.${key}`, money])),
    ...Object.fromEntries(
      COMPARE.flatMap((name) =>
        [...FIGURES, "monthlyIncome"].map((key) => [`result.compare.${name}.${key}`, money]),
      ),
    ),
    ...Object.fromEntries(COMPARE.map((name) => [`result.compare.${name}.yieldOnCost`, percent])),
  },
};
