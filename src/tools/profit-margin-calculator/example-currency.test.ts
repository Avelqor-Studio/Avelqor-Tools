import { describe, expect, it } from "vitest";
import { fillPlaceholders } from "../../lib/content/placeholders";
import { exampleResolver } from "../../lib/content/worked-example";
import breakEven from "../break-even-calculator/tool";
import markup from "../markup-calculator/tool";
import type { ExampleInputs, ToolMeta } from "../types";
import margin from "./tool";

// The Business pages' worked examples in each locale's currency: the English pages keep
// EUR, the Arabic pages write the same figures in SAR. The example reader takes any of the
// calculator's currencies; the amounts follow the example's own `currency` input.

const fill = (tool: ToolMeta, example: ExampleInputs, locale: "en" | "ar", text: string) =>
  fillPlaceholders(text, exampleResolver(tool, example, locale));

const FSI = "⁨";
const PDI = "⁩";
/** An amount as an Arabic page writes it: `ar` with Western digits (D1), isolated. */
const sar = (value: number) =>
  `${FSI}${new Intl.NumberFormat("ar-u-nu-latn", { style: "currency", currency: "SAR" }).format(value)}${PDI}`;

/** A percentage on an Arabic page, isolated. */
const pct = (value: number) =>
  `${FSI}${new Intl.NumberFormat("ar-u-nu-latn", { style: "unit", unit: "percent", maximumFractionDigits: 3 }).format(value)}${PDI}`;

const PRICING = { cost: 45, price: 75, percent: 40 };
const MARKUP = { cost: 80, price: 100, percent: 25, chart: [10, 20, 25, 50, 75, 100] };
const BREAK_EVEN = { fixedCosts: 5000, price: 25, variableCost: 15, goal: 2000, raised: 30 };

describe("Business worked examples per locale currency", () => {
  it("keeps the English profit margin example in euros, with the same figures", () => {
    const text = "{{example.cost}} {{result.profit}} {{result.margin}} {{result.own.price}}";
    expect(fill(margin, { ...PRICING, currency: "EUR" }, "en", text)).toBe(
      "€45.00 €30.00 40% €75.00",
    );
  });

  it("writes the Arabic profit margin example in SAR, the same numbers", () => {
    const example = { ...PRICING, currency: "SAR" };
    expect(fill(margin, example, "ar", "{{example.cost}}")).toBe(sar(45));
    expect(fill(margin, example, "ar", "{{result.profit}}")).toBe(sar(30));
    expect(fill(margin, example, "ar", "{{result.own.price}}")).toBe(sar(75));
    expect(fill(margin, example, "ar", "{{result.margin}}")).toBe(pct(40));
  });

  it("keeps the English markup example and table in euros, and writes the Arabic one in SAR", () => {
    const text = "{{example.cost}} {{result.own.price}} {{result.chart.sixth.margin}}";
    expect(fill(markup, { ...MARKUP, currency: "EUR" }, "en", text)).toBe("€80.00 €100.00 50%");
    const example = { ...MARKUP, currency: "SAR" };
    expect(fill(markup, example, "ar", "{{result.own.price}}")).toBe(sar(100));
    expect(fill(markup, example, "ar", "{{result.chart.first.markup}}")).toBe(pct(10));
  });

  it("keeps the English break-even example in euros, and writes the Arabic one in SAR", () => {
    const text = "{{example.fixedCosts}} {{result.sales}} {{result.goal.sales}} {{result.units}}";
    expect(fill(breakEven, { ...BREAK_EVEN, currency: "EUR" }, "en", text)).toBe(
      "€5,000.00 €12,500.00 €17,500.00 500",
    );
    const example = { ...BREAK_EVEN, currency: "SAR" };
    expect(fill(breakEven, example, "ar", "{{example.fixedCosts}}")).toBe(sar(5000));
    expect(fill(breakEven, example, "ar", "{{result.sales}}")).toBe(sar(12_500));
  });

  it("still requires a currency, and one the calculators support", () => {
    expect(() => margin.example.compute(PRICING)).toThrow(/"currency" must be text/);
    expect(() => breakEven.example.compute({ ...BREAK_EVEN, currency: "XYZ" })).toThrow(
      /supported ISO 4217 code/,
    );
  });
});
