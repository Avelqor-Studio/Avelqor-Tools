import { describe, expect, it } from "vitest";
import {
  amountRule,
  calculatePricing,
  marginOfMarkup,
  PERCENT_RULES,
  type PricingInput,
  validatePricing,
} from "./margin";

// Expected values were computed independently with Python's decimal module (prec 50,
// ROUND_HALF_UP to the minor unit), not with this module: e.g. 10 / (1 − 0.33) = 14.925373… →
// 14.93, then margin = 4.93 / 14.93 = 33.020763563295…%.

const input = (overrides: Partial<PricingInput>): PricingInput => ({
  basis: "margin",
  solve: "percent",
  cost: 0,
  price: 0,
  percent: 0,
  currency: "USD",
  ...overrides,
});

describe("calculatePricing: percentages from cost and price", () => {
  it("gives margin, markup and profit", () => {
    const result = calculatePricing(input({ cost: 45, price: 75 }));
    expect(result.profit).toBe(30);
    expect(result.margin).toBe(40);
    expect(result.markup).toBeCloseTo(66.6666666666667, 12);
  });

  it("gives the same figures whichever page asks", () => {
    const margin = calculatePricing(input({ cost: 45, price: 75 }));
    const markup = calculatePricing(input({ basis: "markup", cost: 45, price: 75 }));
    expect(markup).toEqual(margin);
  });

  it("shows a loss as negative profit, margin and markup", () => {
    const result = calculatePricing(input({ cost: 120, price: 100 }));
    expect(result.profit).toBe(-20);
    expect(result.margin).toBe(-20);
    expect(result.markup).toBeCloseTo(-16.6666666666667, 12);
  });

  it("gives 0 at break-even", () => {
    expect(calculatePricing(input({ cost: 19.99, price: 19.99 }))).toEqual({
      cost: 19.99,
      price: 19.99,
      profit: 0,
      margin: 0,
      markup: 0,
    });
  });

  it("has no markup on a cost of 0, and no margin at a price of 0", () => {
    const free = calculatePricing(input({ cost: 0, price: 50 }));
    expect(free.margin).toBe(100);
    expect(free.markup).toBeNull();
    const given = calculatePricing(input({ basis: "markup", cost: 50, price: 0 }));
    expect(given.markup).toBe(-100);
    expect(given.margin).toBeNull();
  });

  it("keeps markup = m / (1 − m) for every margin it gives", () => {
    for (const [cost, price] of [
      [45, 75],
      [10, 14.93],
      [1, 3],
      [120, 100],
      [0.01, 999_999.99],
    ] as const) {
      const { margin, markup } = calculatePricing(input({ cost, price }));
      if (margin === null || markup === null) throw new Error("both exist");
      const identity = (margin / (100 - margin)) * 100;
      expect(Math.abs(markup - identity) / Math.abs(markup)).toBeLessThan(1e-6);
    }
  });
});

describe("calculatePricing: a price or a cost from a percentage", () => {
  it("solves a price from a margin, rounded half up, then shows the margin it gives", () => {
    const result = calculatePricing(input({ solve: "price", cost: 10, percent: 33 }));
    expect(result.price).toBe(14.93);
    expect(result.profit).toBe(4.93);
    expect(result.margin).toBeCloseTo(33.0207635632954, 12);
    expect(result.markup).toBeCloseTo(49.3, 12);
  });

  it("solves a cost from a margin", () => {
    const result = calculatePricing(input({ solve: "cost", price: 100, percent: 37.5 }));
    expect(result).toEqual({ cost: 62.5, price: 100, profit: 37.5, margin: 37.5, markup: 60 });
  });

  it("solves a price from a markup", () => {
    const result = calculatePricing(
      input({ basis: "markup", solve: "price", cost: 80, percent: 25 }),
    );
    expect(result).toEqual({ cost: 80, price: 100, profit: 20, margin: 20, markup: 25 });
  });

  it("solves a cost from a markup", () => {
    const result = calculatePricing(
      input({ basis: "markup", solve: "cost", price: 19.99, percent: 30 }),
    );
    expect(result.cost).toBe(15.38);
    expect(result.profit).toBe(4.61);
    expect(result.markup).toBeCloseTo(29.9739921976593, 12);
    expect(result.margin).toBeCloseTo(23.0615307653827, 12);
  });

  it("tells a margin and a markup of the same percentage apart", () => {
    // 40 % of the price versus 40 % on the cost, both from a cost of 45.
    const margin = calculatePricing(input({ solve: "price", cost: 45, percent: 40 }));
    const markup = calculatePricing(
      input({ basis: "markup", solve: "price", cost: 45, percent: 40 }),
    );
    expect(margin.price).toBe(75);
    expect(markup.price).toBe(63);
    expect(markup.margin).toBeCloseTo(28.5714285714286, 12);
  });

  it("rounds an exact half up, not to even", () => {
    // 2.5 cents: half-even would give 2.
    const loss = calculatePricing(
      input({ basis: "markup", solve: "price", cost: 0.05, percent: -50 }),
    );
    expect(loss.price).toBe(0.03);
    expect(loss.profit).toBe(-0.02);
    expect(loss.margin).toBeCloseTo(-66.6666666666667, 12);
    expect(loss.markup).toBe(-40);
    const cost = calculatePricing(input({ solve: "cost", price: 0.05, percent: 50 }));
    expect(cost.cost).toBe(0.03);
  });

  it("rounds to each currency's minor unit (JPY 0, KWD 3)", () => {
    const yen = calculatePricing(
      input({ solve: "price", cost: 1234, percent: 15, currency: "JPY" }),
    );
    expect(yen.price).toBe(1452);
    expect(yen.margin).toBeCloseTo(15.0137741046832, 12);
    expect(yen.markup).toBeCloseTo(17.6661264181523, 12);

    const dinar = calculatePricing(
      input({ basis: "markup", solve: "price", cost: 12.345, percent: 12.5, currency: "KWD" }),
    );
    expect(dinar.price).toBe(13.888);
    expect(dinar.profit).toBe(1.543);
    expect(dinar.markup).toBeCloseTo(12.4989874443094, 12);
    // 0.0015 KWD rounds half up to 0.002.
    const fils = calculatePricing(
      input({ basis: "markup", solve: "price", cost: 0.001, percent: 50, currency: "KWD" }),
    );
    expect(fils.price).toBe(0.002);
    expect(fils.markup).toBe(100);
  });

  it("is exact at the largest amounts", () => {
    const result = calculatePricing(
      input({
        basis: "markup",
        solve: "cost",
        price: 999_999_999.999,
        percent: 0,
        currency: "KWD",
      }),
    );
    expect(result.cost).toBe(999_999_999.999);
    expect(result.profit).toBe(0);
  });

  it("takes the percentage to 3 decimals and the margin up to its last value", () => {
    const tiny = calculatePricing(input({ solve: "price", cost: 2, percent: -0.001 }));
    expect(tiny.price).toBe(2);
    const top = calculatePricing(input({ solve: "price", cost: 1, percent: 99.999 }));
    expect(top.price).toBe(100_000);
    expect(top.margin).toBeCloseTo(99.999, 12);
  });
});

describe("validatePricing", () => {
  const codes = (overrides: Partial<PricingInput>) =>
    validatePricing(input(overrides)).map(({ key, code }) => `${key}:${code}`);

  it("accepts valid input and checks only the two inputs the solve uses", () => {
    expect(codes({ cost: 45, price: 75 })).toEqual([]);
    expect(codes({ solve: "price", cost: 45, price: Number.NaN, percent: 40 })).toEqual([]);
    expect(codes({ solve: "cost", cost: -1, price: 75, percent: 40 })).toEqual([]);
  });

  it("refuses a margin of 100 % or more and a markup of −100 % or less", () => {
    expect(codes({ solve: "price", cost: 10, percent: 100 })).toEqual(["percent:range"]);
    expect(codes({ solve: "price", cost: 10, percent: 99.9995 })).toEqual(["percent:range"]);
    expect(codes({ basis: "markup", solve: "price", cost: 10, percent: -100 })).toEqual([
      "percent:range",
    ]);
    expect(codes({ basis: "markup", solve: "cost", price: 10, percent: -99.999 })).toEqual([]);
    expect(PERCENT_RULES.margin.max).toBeLessThan(100);
    expect(PERCENT_RULES.markup.min).toBeGreaterThan(-100);
  });

  it("refuses a markup on a cost of 0 and a margin of a price of 0", () => {
    expect(codes({ basis: "markup", cost: 0, price: 10 })).toEqual(["cost:zero"]);
    expect(codes({ cost: 10, price: 0 })).toEqual(["price:zero"]);
  });

  it("refuses solving from an amount of 0, which would give 0", () => {
    expect(codes({ solve: "price", cost: 0, percent: 25 })).toEqual(["cost:zero"]);
    expect(codes({ basis: "markup", solve: "cost", price: 0, percent: 25 })).toEqual([
      "price:zero",
    ]);
  });

  it("refuses negative amounts, empty fields and more decimals than the currency has", () => {
    expect(codes({ cost: -5, price: 10 })).toEqual(["cost:range"]);
    expect(codes({ cost: Number.NaN, price: Number.NaN })).toEqual(["cost:number", "price:number"]);
    expect(codes({ cost: 10.555, price: 20 })).toEqual(["cost:decimals"]);
    expect(codes({ cost: 10.5, price: 20, currency: "JPY" })).toEqual(["cost:decimals"]);
    expect(codes({ cost: 1.2345, price: 2, currency: "KWD" })).toEqual(["cost:decimals"]);
    expect(codes({ cost: 1.234, price: 2, currency: "KWD" })).toEqual([]);
    expect(codes({ solve: "price", cost: 10, percent: 12.3456 })).toEqual(["percent:decimals"]);
    expect(codes({ cost: 1, price: 1_000_000_000.01 })).toEqual(["price:range"]);
  });

  it("reports a solved amount over the maximum on the percentage", () => {
    expect(codes({ solve: "price", cost: 1_000_000_000, percent: 50 })).toEqual(["percent:total"]);
    expect(codes({ basis: "markup", solve: "cost", price: 1_000_000, percent: -99.999 })).toEqual([
      "percent:total",
    ]);
    expect(codes({ solve: "price", cost: 500_000_000, percent: 50 })).toEqual([]);
  });

  it("refuses unknown choices and currencies", () => {
    expect(codes({ basis: "fee" as never })).toEqual(["basis:choice"]);
    expect(codes({ solve: "profit" as never })).toEqual(["solve:choice"]);
    expect(codes({ currency: "XXX" })).toEqual(["currency:choice"]);
    expect(amountRule("XXX")).toEqual({ min: 0, max: 1_000_000_000 });
  });

  it("makes calculatePricing throw rather than return NaN or Infinity", () => {
    expect(() => calculatePricing(input({ cost: 10, price: 0 }))).toThrow(RangeError);
    expect(() => calculatePricing(input({ solve: "price", cost: 10, percent: 100 }))).toThrow(
      /percent/,
    );
  });
});

describe("marginOfMarkup", () => {
  it("gives k / (100 + k) in percent", () => {
    expect(marginOfMarkup(25)).toBe(20);
    expect(marginOfMarkup(100)).toBe(50);
    expect(marginOfMarkup(10)).toBeCloseTo(9.09090909090909, 12);
    expect(marginOfMarkup(-50)).toBe(-100);
  });

  it("refuses a markup outside its rule", () => {
    expect(() => marginOfMarkup(-100)).toThrow(RangeError);
    expect(() => marginOfMarkup(100_001)).toThrow(RangeError);
    expect(() => marginOfMarkup(Number.NaN)).toThrow(RangeError);
  });
});
