import { calculateBreakEven } from "../../lib/finance/break-even";
import { CURRENCY_CODES } from "../../lib/finance/currency";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The break-even page's worked example: the page shows the figures of the
// frontmatter `example`, so no number in the copy is typed by hand. Amounts are
// written in the example's own `currency` input, which each locale's page sets (EUR in English, SAR
// in Arabic) and which must be one of the calculator's currencies. `result.*` is the
// break-even point of the example's inputs; `result.goal.*` the same with the `goal` target
// profit; `result.raised.*` the same at the `raised` selling price (the FAQ on a price rise).

const KEYS = [
  "fixedCosts",
  "price",
  "variableCost",
  "targetProfit",
  "currency",
  "goal",
  "raised",
] as const;

// Written in the example's own `currency` input (exampleResolver); EUR stands in here.
const money: Intl.NumberFormatOptions = { style: "currency", currency: "EUR" };
// Percent units (40 means 40 %), so "unit" and not "percent", which would print 4,000 %.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
};

/** The break-even point; the example must have one. */
function point(input: Parameters<typeof calculateBreakEven>[0]) {
  const result = calculateBreakEven(input);
  if (result.kind !== "units")
    throw new Error("the break-even example needs a price above the variable cost");
  return result;
}

export const breakEvenExample: ToolExample = {
  compute: (inputs) => {
    const read = exampleReader(inputs, KEYS, "break-even calculator", CURRENCY_CODES);
    const base = {
      fixedCosts: read.number("fixedCosts"),
      price: read.number("price"),
      variableCost: read.number("variableCost"),
      targetProfit: read.number("targetProfit", 0),
      currency: read.currency(),
    };
    return {
      ...point(base),
      goal: point({ ...base, targetProfit: read.number("goal") }),
      raised: point({ ...base, price: read.number("raised") }),
    };
  },
  formats: {
    ...Object.fromEntries(
      ["fixedCosts", "price", "variableCost", "targetProfit", "goal", "raised"].map((key) => [
        `example.${key}`,
        money,
      ]),
    ),
    ...Object.fromEntries(
      ["result", "result.goal", "result.raised"].flatMap((path) => [
        [`${path}.sales`, money],
        [`${path}.contribution`, money],
        [`${path}.ratio`, percent],
      ]),
    ),
  },
};
