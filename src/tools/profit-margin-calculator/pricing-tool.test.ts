import { describe, expect, it } from "vitest";
import type { PricingBasis } from "../../lib/finance/margin";
import markupTool from "../markup-calculator/tool";
import { conversionChart } from "./pricing-example";
import {
  type PricingDraft,
  type PricingFormats,
  pricingConfig,
  STATE_KEYS,
  shownPercent,
} from "./pricing-tool";

// The pages' mapping from the fields to the pricing model: which fields show in each mode,
// the result items and their notes, the wording of each error, and the share link.

const format: PricingFormats = {
  money: (value) => `€${value.toFixed(2)}`,
  // As the island: up to 3 decimals.
  percent: (value) => `${Number(value.toFixed(3))}%`,
  number: (value) => value.toLocaleString("en-US"),
};

function run(basis: PricingBasis, draft: Partial<PricingDraft>, currency = "EUR" as const) {
  const config = pricingConfig(basis);
  const full = { ...config.codec.defaults, ...draft } as PricingDraft;
  return config.evaluate(full, { currency, locale: "en", format });
}

function figures(basis: PricingBasis, draft: Partial<PricingDraft>) {
  const outcome = run(basis, draft);
  if (!outcome.ok) throw new Error([...outcome.errors.values()].join("; "));
  return outcome;
}

describe("pricingConfig: fields", () => {
  it("opens the margin page on the margin and the markup page on the selling price", () => {
    expect(pricingConfig("margin").codec.defaults["mode"]).toBe("percent");
    expect(pricingConfig("markup").codec.defaults["mode"]).toBe("price");
    const options = (basis: PricingBasis) => {
      const radio = pricingConfig(basis).fields[0];
      return radio?.kind === "radio" ? radio.options.map(({ value }) => value) : [];
    };
    expect(options("margin")).toEqual(["percent", "price", "cost"]);
    expect(options("markup")).toEqual(["price", "percent", "cost"]);
  });

  it("hides the field the mode works out", () => {
    const shown = (mode: string) =>
      pricingConfig("margin")
        .fields.filter(
          (spec) => spec.kind === "number" && spec.shown({ mode } as unknown as PricingDraft),
        )
        .map((spec) => spec.key);
    expect(shown("percent")).toEqual(["cost", "price"]);
    expect(shown("price")).toEqual(["cost", "percent"]);
    expect(shown("cost")).toEqual(["price", "percent"]);
  });

  it("lets the percentage go negative, for a loss", () => {
    const percent = pricingConfig("markup").fields.find((spec) => spec.key === "percent");
    expect(percent?.kind === "number" && percent.min).toBe(-99.999);
    expect(percent?.kind === "number" && percent.inputmode).toBeUndefined();
  });
});

describe("pricingConfig: results", () => {
  it("shows the margin first, then profit and the markup with the difference", () => {
    const { items, message } = figures("margin", { mode: "percent", cost: 45, price: 75 });
    expect(items.map(({ key, value }) => [key, value])).toEqual([
      ["margin", "40%"],
      ["profit", "€30.00"],
      ["markup", "66.667%"],
    ]);
    expect(items[0]?.primary).toBe(true);
    expect(items[2]?.note).toBe(
      "Profit as a share of the cost. Margin is the same profit as a share of the selling price.",
    );
    expect(message).toBeUndefined();
  });

  it("shows a solved price, then the margin it gives with a note when rounding moved it", () => {
    const { items } = figures("margin", { mode: "price", cost: 10, percent: 33 });
    expect(items.map(({ key, value }) => [key, value])).toEqual([
      ["price", "€14.93"],
      ["profit", "€4.93"],
      ["margin", "33.021%"],
      ["markup", "49.3%"],
    ]);
    expect(items[2]?.note).toBe(
      "Worked out from the rounded amount, so it can differ slightly from the 33% you entered.",
    );
    const exact = figures("margin", { mode: "price", cost: 45, percent: 40 });
    expect(exact.items.find(({ key }) => key === "margin")?.note).toBeUndefined();
  });

  it("explains margin on the markup page", () => {
    const { items } = figures("markup", { mode: "price", cost: 80, percent: 25 });
    expect(items.map(({ key, value }) => [key, value])).toEqual([
      ["price", "€100.00"],
      ["profit", "€20.00"],
      ["markup", "25%"],
      ["margin", "20%"],
    ]);
    expect(items[3]?.note).toMatch(/^Profit as a share of the selling price\./);
  });

  it("solves a cost", () => {
    const { items } = figures("markup", { mode: "cost", price: 19.99, percent: 30 });
    expect(items[0]).toMatchObject({ key: "cost", value: "€15.38", primary: true });
  });

  it("shows a loss as a loss, and break-even", () => {
    const loss = figures("margin", { mode: "percent", cost: 120, price: 100 });
    expect(loss.message).toBe("The selling price is below the cost, so this sale makes a loss.");
    expect(loss.items.find(({ key }) => key === "profit")).toMatchObject({
      label: "Loss",
      value: "€20.00",
    });
    expect(loss.items[0]?.value).toBe("-20%");
    const even = figures("markup", { mode: "percent", cost: 50, price: 50 });
    expect(even.message).toBe("The selling price equals the cost: no profit and no loss.");
    expect(even.items.find(({ key }) => key === "profit")?.label).toBe("Profit");
  });

  it("says a percentage is not defined where its base is 0", () => {
    const free = figures("margin", { mode: "percent", cost: 0, price: 50 });
    expect(free.items.find(({ key }) => key === "markup")).toMatchObject({
      value: "Not defined",
      note: "There is no markup on a cost of 0.",
    });
    const given = figures("markup", { mode: "percent", cost: 50, price: 0 });
    expect(given.items.find(({ key }) => key === "margin")?.value).toBe("Not defined");
  });
});

describe("percentages near ±100 %", () => {
  it("never prints a margin below 100 % or a markup above -100 % as ±100 %", () => {
    expect(shownPercent(99.9999)).toBe(99.999);
    expect(shownPercent(99.99951)).toBe(99.999);
    expect(shownPercent(-99.99999)).toBe(-99.999);
    // Exact halves: Intl rounds them away from zero, so both would print ±100 %.
    expect(shownPercent(-99.9995)).toBe(-99.999);
    expect(shownPercent(99.9995)).toBe(99.999);
    // Elsewhere the value is kept for the formatter to round as usual.
    expect(shownPercent(99.9994)).toBe(99.9994);
    expect(shownPercent(33.3333)).toBe(33.3333);
    expect(shownPercent(100)).toBe(100);
    expect(shownPercent(-100)).toBe(-100);
    expect(shownPercent(100.0004)).toBe(100.0004);
  });

  it("shows a 99.9999 % margin as 99.999 %, and a typed 33.333 % in full", () => {
    const top = figures("margin", { mode: "percent", cost: 1, price: 1_000_000 });
    expect(top.items[0]).toMatchObject({ key: "margin", value: "99.999%" });
    const note = figures("margin", { mode: "price", cost: 10, percent: 33.333 }).items.find(
      ({ key }) => key === "margin",
    )?.note;
    expect(note).toContain("the 33.333% you entered");
  });
});

describe("pricingConfig: errors", () => {
  const errors = (basis: PricingBasis, draft: Partial<PricingDraft>, currency = "EUR") => {
    const outcome = run(basis, draft, currency as "EUR");
    return outcome.ok ? {} : Object.fromEntries(outcome.errors);
  };

  it("refuses a margin of 100% or more in the page's words", () => {
    expect(errors("margin", { mode: "price", cost: 10, percent: 100 })).toEqual({
      percent: "Enter a margin from -10,000 to 99.999. A margin of 100% would mean a cost of 0.",
    });
    expect(errors("markup", { mode: "price", cost: 10, percent: -100 })).toEqual({
      percent:
        "Enter a markup from -99.999 to 100,000. A markup of -100% would mean a selling price of 0.",
    });
  });

  it("refuses a markup on a cost of 0 and a margin of a price of 0", () => {
    expect(errors("markup", { mode: "percent", cost: 0, price: 10 })).toEqual({
      cost: "Enter a cost above 0. There is no markup on a cost of 0.",
    });
    expect(errors("margin", { mode: "percent", cost: 10, price: 0 })).toEqual({
      price: "Enter a selling price above 0. There is no margin at a price of 0.",
    });
    expect(errors("margin", { mode: "price", cost: 0, percent: 10 })).toEqual({
      cost: "Enter an amount above 0.",
    });
  });

  it("refuses empty, negative and over-precise amounts", () => {
    expect(errors("margin", { mode: "percent", cost: null, price: -1 })).toEqual({
      cost: "Enter a number.",
      price: "Enter a number from 0 to 1,000,000,000.",
    });
    expect(errors("margin", { mode: "percent", cost: 1.005, price: 2 })).toEqual({
      cost: "Use at most 2 decimal places.",
    });
    expect(errors("margin", { mode: "percent", cost: 1.5, price: 2 }, "JPY")).toEqual({
      cost: "Enter a whole number from 0 to 1,000,000,000.",
    });
  });

  it("reports a solved amount over the maximum on the percentage", () => {
    expect(errors("margin", { mode: "price", cost: 1_000_000_000, percent: 50 })).toEqual({
      percent: "This gives an amount over 1,000,000,000. Change the percentage.",
    });
  });
});

describe("share link", () => {
  it("uses the same short keys on both pages", () => {
    expect(STATE_KEYS).toEqual({ mode: "w", cost: "k", price: "p", percent: "r", currency: "c" });
  });

  it("round-trips 3-decimal amounts, a negative percentage and the currency", () => {
    const { codec } = pricingConfig("markup");
    const state = {
      ...codec.defaults,
      mode: "cost",
      price: 12.345,
      percent: -12.5,
      currency: "KWD",
    };
    const decoded = codec.decode(codec.encode(state));
    expect(decoded.issues).toEqual([]);
    expect(decoded.state).toEqual(state);
  });

  it("replaces a margin of 100% in a link and says so", () => {
    const { state, issues } = pricingConfig("margin").codec.decode("#v=1&w=price&r=100");
    expect(issues.length).toBeGreaterThan(0);
    expect(state["percent"]).not.toBe(100);
  });
});

describe("the markup page's conversion table", () => {
  // margin = k / (100 + k): 10/110, 20/120, 25/125, 50/150, 75/175, 100/200.
  it("turns the frontmatter markups into margins, shown to 3 decimals", () => {
    const { compute, formats = {} } = markupTool.example;
    const result = compute({
      cost: 80,
      price: 100,
      percent: 25,
      currency: "USD",
      chart: [10, 20, 25, 50, 75, 100],
    }) as { chart: Record<string, { markup: number; margin: number }> };
    const shown = Object.entries(result.chart).map(([row, { markup, margin }]) => [
      new Intl.NumberFormat("en-US", formats[`result.chart.${row}.markup`]).format(markup),
      new Intl.NumberFormat("en-US", formats[`result.chart.${row}.margin`]).format(margin),
    ]);
    expect(shown).toEqual([
      ["10%", "9.091%"],
      ["20%", "16.667%"],
      ["25%", "20%"],
      ["50%", "33.333%"],
      ["75%", "42.857%"],
      ["100%", "50%"],
    ]);
    expect(Object.keys(result.chart)).toEqual([
      "first",
      "second",
      "third",
      "fourth",
      "fifth",
      "sixth",
    ]);
  });

  it("refuses a chart that is empty, too long, not numbers or out of the markup rule", () => {
    expect(() => conversionChart([])).toThrow(/1 to 6/);
    expect(() => conversionChart([1, 2, 3, 4, 5, 6, 7])).toThrow(/1 to 6/);
    expect(() => conversionChart(["10"])).toThrow(/numbers/);
    expect(() => conversionChart([-100])).toThrow(RangeError);
  });
});
