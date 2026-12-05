import { CURRENCY_CODES } from "../../lib/finance/currency";
import {
  calculatePricing,
  marginOfMarkup,
  type PricingBasis,
  type PricingInput,
} from "../../lib/finance/margin";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";

// The worked example of the profit margin and markup pages: the page shows the
// figures of the frontmatter `example`, so no number in the copy is typed by hand.
// Amounts are written in the example's own `currency` input, which each locale's page sets (EUR
// in English, SAR in Arabic) and which must be one of the calculator's currencies; the
// figures are the same in every locale. `result.*` are the figures from the cost and the price;
// `result.own` is the price from the cost and the page's percentage, `result.other` the price from
// the same cost and percentage taken as the other basis (40 % margin versus 40 % markup). An optional `chart` (markups, in percent)
// gives the markup page's conversion table: `result.chart.<first…sixth>.markup` and `.margin`.
// Placeholder keys are words, never numbers (src/lib/content/placeholders.ts); a seventh row or
// a misspelled key fails the build as any unknown placeholder does.

const KEYS = ["cost", "price", "percent", "currency", "chart"] as const;

/** The conversion table's row keys, in order. */
const ROWS = ["first", "second", "third", "fourth", "fifth", "sixth"] as const;

/** Markup → margin for each markup in the frontmatter `chart`, keyed by ROWS. */
export function conversionChart(
  chart: unknown,
): Record<string, { markup: number; margin: number }> {
  if (!Array.isArray(chart) || chart.length === 0 || chart.length > ROWS.length) {
    throw new Error(`example input "chart" must list 1 to ${ROWS.length} markups`);
  }
  return Object.fromEntries(
    chart.map((markup, index) => {
      if (typeof markup !== "number") throw new Error(`example input "chart" must hold numbers`);
      return [ROWS[index] as string, { markup, margin: marginOfMarkup(markup) }];
    }),
  );
}

// Written in the example's own `currency` input (exampleResolver); EUR stands in here.
const money: Intl.NumberFormatOptions = { style: "currency", currency: "EUR" };
// Percent units (40 means 40 %), so "unit" and not "percent", which would print 4,000 %. Up to 3
// decimals, as on the page. The example's figures come from fixed frontmatter far from ±100 %,
// so the page's cut toward zero at that boundary (shownPercent) is not needed here.
const percent: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
};

const AMOUNTS = ["cost", "price", "profit"] as const;
const SHARES = ["margin", "markup"] as const;

export function pricingExample(basis: PricingBasis, tool: string): ToolExample {
  const other: PricingBasis = basis === "margin" ? "markup" : "margin";
  return {
    compute: (inputs) => {
      const read = exampleReader(inputs, KEYS, tool, CURRENCY_CODES);
      const base: PricingInput = {
        basis,
        solve: "percent",
        cost: read.number("cost"),
        price: read.number("price"),
        percent: read.number("percent"),
        currency: read.currency(),
      };
      return {
        ...calculatePricing(base),
        own: calculatePricing({ ...base, solve: "price" }),
        other: calculatePricing({ ...base, basis: other, solve: "price" }),
        ...(inputs["chart"] === undefined ? {} : { chart: conversionChart(inputs["chart"]) }),
      };
    },
    formats: {
      "example.cost": money,
      "example.price": money,
      "example.percent": percent,
      ...Object.fromEntries(
        ROWS.flatMap((row) => [
          [`result.chart.${row}.markup`, percent],
          [`result.chart.${row}.margin`, percent],
        ]),
      ),
      ...Object.fromEntries(
        ["result", "result.own", "result.other"].flatMap((path) => [
          ...AMOUNTS.map((key) => [`${path}.${key}`, money]),
          ...SHARES.map((key) => [`${path}.${key}`, percent]),
        ]),
      ),
    },
  };
}
