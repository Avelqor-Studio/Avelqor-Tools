import { describe, expect, it } from "vitest";
import type { GrowthDraft, GrowthFormats } from "../compound-interest/growth-tool";
import { codec, config, toInput } from "./dividend-tool";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const format: GrowthFormats = {
  money: usd.format,
  percent: (value) =>
    `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)}%`,
  number: new Intl.NumberFormat("en-US").format,
};
const context = { currency: "USD", locale: "en", format } as const;
const defaults = (): GrowthDraft => ({ ...codec.defaults }) as GrowthDraft;
const evaluate = (draft: GrowthDraft) => config.evaluate(draft, context);
const values = (draft: GrowthDraft) => {
  const outcome = evaluate(draft);
  if (!outcome.ok) throw new Error("expected results");
  return Object.fromEntries(outcome.items.map((item) => [item.key, item.value]));
};

describe("dividend page state", () => {
  it("defaults to the worked example, reinvested", () => {
    expect(toInput(defaults(), 4)).toEqual({
      initialAmount: 10_000,
      monthlyContribution: 100,
      dividendYield: 4,
      dividendGrowth: 5,
      priceGrowth: 4,
      years: 10,
      frequency: "quarterly",
      reinvest: true,
      dividendTax: 0,
    });
    const outcome = evaluate(defaults());
    if (!outcome.ok) throw new Error("expected results");
    expect(outcome.items[0]).toMatchObject({ key: "finalValue", primary: true });
    expect(outcome.items.map((item) => item.key)).toEqual([
      "finalValue",
      "finalYearDividends",
      "totalDividends",
      "totalInvested",
      "yieldOnCost",
      "reinvestDifference",
    ]);
    expect(outcome.table?.rows).toHaveLength(10);
    expect(outcome.table?.file).toBe("dividend-plan.csv");
  });

  it("works out the yield from a share price and a dividend, the same as typing it", () => {
    const typed = values(defaults());
    const byPrice = values({ ...defaults(), source: "price", sharePrice: 50, dividendPerShare: 2 });
    expect(byPrice["dividendYield"]).toBe("4%");
    expect(byPrice["finalValue"]).toBe(typed["finalValue"]);
    // 1 on 30 is 3.333… %: more decimals than a typed yield allows are fine here.
    expect(
      values({ ...defaults(), source: "price", sharePrice: 30, dividendPerShare: 1 })[
        "dividendYield"
      ],
    ).toBe("3.33%");
  });

  it("reports a share price of 0 and a dividend above the price on their fields", () => {
    const zero = evaluate({ ...defaults(), source: "price", sharePrice: 0 });
    if (zero.ok) throw new Error("expected errors");
    expect(zero.errors.get("sharePrice")).toBe("Enter a share price above 0.");
    const over = evaluate({ ...defaults(), source: "price", sharePrice: 10, dividendPerShare: 11 });
    if (over.ok) throw new Error("expected errors");
    expect(Object.fromEntries(over.errors)).toEqual({
      dividendPerShare: "Enter a dividend no larger than the share price.",
    });
  });

  it("reports a result too large to show on the years", () => {
    const outcome = evaluate({ ...defaults(), priceGrowth: -99 });
    if (outcome.ok) throw new Error("expected errors");
    expect(Object.fromEntries(outcome.errors)).toEqual({
      years: "The result is too large to show. Use fewer years or smaller rates.",
    });
  });

  it("checks the typed yield only when it is the source", () => {
    const typed = evaluate({ ...defaults(), dividendYield: 4.1234 });
    if (typed.ok) throw new Error("expected errors");
    expect(typed.errors.get("dividendYield")).toBe("Use at most 3 decimal places.");
    expect(evaluate({ ...defaults(), source: "price", dividendYield: 4.1234 }).ok).toBe(true);
  });

  it("takes negative growth, and reports each invalid field with its rule's wording", () => {
    expect(evaluate({ ...defaults(), dividendGrowth: -20, priceGrowth: -10 }).ok).toBe(true);
    const outcome = evaluate({ ...defaults(), years: 0, priceGrowth: -100, dividendTax: 101 });
    if (outcome.ok) throw new Error("expected errors");
    expect(Object.fromEntries(outcome.errors)).toEqual({
      priceGrowth: "Enter a number from -99 to 100.",
      years: "Enter a whole number from 1 to 100.",
      dividendTax: "Enter a number from 0 to 100.",
    });
  });

  it("says where the value comes from, and shows the tax when there is one", () => {
    const cash = evaluate({ ...defaults(), reinvest: "no", dividendTax: 15 });
    if (!cash.ok) throw new Error("expected results");
    const notes = Object.fromEntries(cash.items.map((item) => [item.key, item.note]));
    expect(notes["finalValue"]).toMatch(/^After 10 years: the shares plus \$[\d,.]+ of dividends/);
    expect(notes["totalDividends"]).toMatch(/^Every payment after tax\. Tax taken: \$[\d,.]+\.$/);
    expect(notes["finalYearDividends"]).toMatch(
      /^After tax: about \$[\d,.]+ a month on average\.$/,
    );
  });

  it("writes the inputs that differ from the defaults into the link", () => {
    expect(codec.encode(codec.defaults)).toBe("");
    const hash = codec.encode({ ...codec.defaults, years: 20, dividendGrowth: -5 });
    const params = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, "")));
    expect(params).toEqual({ v: "1", g: "-5", y: "20" });
    expect(codec.decode(hash).state).toMatchObject({
      dividendGrowth: -5,
      years: 20,
      reinvest: "yes",
    });
  });
});
