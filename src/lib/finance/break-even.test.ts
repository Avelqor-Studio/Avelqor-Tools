import { describe, expect, it } from "vitest";
import {
  amountRule,
  type BreakEvenInput,
  calculateBreakEven,
  MAX_AMOUNT,
  validateBreakEven,
} from "./break-even";

// Expected values were computed independently with Python's decimal module (prec 60): units with
// ROUND_CEILING on (fixed costs + target) / (price − variable cost), the ratio with ROUND_HALF_UP
// to 2 decimals on (price − variable cost) / price × 100. E.g. 5,000 / (30 − 15) = 333.33… → 334
// units, 334 × 30 = 10,020; 1,000.5 / 0.625 = 1,600.8 → 1,601 units in KWD.

const input = (overrides: Partial<BreakEvenInput>): BreakEvenInput => ({
  fixedCosts: 5000,
  price: 25,
  variableCost: 15,
  targetProfit: 0,
  currency: "EUR",
  ...overrides,
});

describe("calculateBreakEven", () => {
  it("gives the units, the sales, the contribution and its ratio", () => {
    expect(calculateBreakEven(input({}))).toEqual({
      kind: "units",
      units: 500,
      sales: 12_500,
      contribution: 10,
      ratio: 40,
    });
  });

  it("rounds the units up to a whole unit, and the sales are those units at the price", () => {
    const result = calculateBreakEven(input({ price: 30 }));
    expect(result).toMatchObject({ kind: "units", units: 334, sales: 10_020, ratio: 50 });
  });

  it("divides exactly: 0.3 / (0.3 − 0.2) is 3 units, where float division gives 3.0000000000000004", () => {
    expect(0.3 / (0.3 - 0.2)).toBeGreaterThan(3);
    const result = calculateBreakEven(input({ fixedCosts: 0.3, price: 0.3, variableCost: 0.2 }));
    expect(result).toMatchObject({ kind: "units", units: 3, sales: 0.9, ratio: 33.33 });
  });

  it("adds a target profit to the fixed costs", () => {
    const result = calculateBreakEven(
      input({ fixedCosts: 18_000, price: 100, variableCost: 20, targetProfit: 16_000 }),
    );
    expect(result).toMatchObject({ kind: "units", units: 425, sales: 42_500, ratio: 80 });
    expect(calculateBreakEven(input({ targetProfit: 2000 }))).toMatchObject({
      units: 700,
      sales: 17_500,
    });
  });

  it("rounds the ratio half up, away from zero, not to even", () => {
    // 0.1 / 80 = 0.125 %: 0.13 (half even would give 0.12); −0.125 % gives −0.13.
    expect(calculateBreakEven(input({ fixedCosts: 1, price: 80, variableCost: 79.9 }))).toEqual({
      kind: "units",
      units: 10,
      sales: 800,
      contribution: 0.1,
      ratio: 0.13,
    });
    expect(calculateBreakEven(input({ fixedCosts: 1, price: 80, variableCost: 80.1 }))).toEqual({
      kind: "none",
      contribution: -0.1,
      ratio: -0.13,
    });
  });

  it("has no break-even when the price is at or below the variable cost", () => {
    expect(calculateBreakEven(input({ price: 15 }))).toEqual({
      kind: "none",
      contribution: 0,
      ratio: 0,
    });
    expect(calculateBreakEven(input({ price: 10 }))).toEqual({
      kind: "none",
      contribution: -5,
      ratio: -50,
    });
    // At a price of 0 there is no ratio either.
    expect(calculateBreakEven(input({ price: 0, variableCost: 0 }))).toEqual({
      kind: "none",
      contribution: 0,
      ratio: null,
    });
  });

  it("needs 0 units when there are no fixed costs and no target, whatever the contribution", () => {
    expect(calculateBreakEven(input({ fixedCosts: 0 }))).toMatchObject({ units: 0, sales: 0 });
    expect(calculateBreakEven(input({ fixedCosts: 0, price: 10 }))).toEqual({
      kind: "units",
      units: 0,
      sales: 0,
      contribution: -5,
      ratio: -50,
    });
  });

  it("works in whole yen and in fils", () => {
    const yen = calculateBreakEven(
      input({ fixedCosts: 100_000, price: 1500, variableCost: 900, currency: "JPY" }),
    );
    expect(yen).toMatchObject({ units: 167, sales: 250_500, contribution: 600, ratio: 40 });
    const fils = calculateBreakEven(
      input({ fixedCosts: 1000.5, price: 2.125, variableCost: 1.5, currency: "KWD" }),
    );
    expect(fils).toMatchObject({
      units: 1601,
      sales: 3402.125,
      contribution: 0.625,
      ratio: 29.41,
    });
  });

  it("handles the largest amounts exactly", () => {
    const top = { fixedCosts: MAX_AMOUNT, targetProfit: MAX_AMOUNT };
    expect(calculateBreakEven(input({ ...top, price: MAX_AMOUNT, variableCost: 0 }))).toEqual({
      kind: "units",
      units: 2,
      sales: 2_000_000_000,
      contribution: MAX_AMOUNT,
      ratio: 100,
    });
    // A one-cent contribution: 200,000,000,000 units, 4,000,000,000 in sales.
    expect(
      calculateBreakEven(input({ ...top, price: 0.02, variableCost: 0.01, currency: "USD" })),
    ).toMatchObject({ units: 200_000_000_000, sales: 4_000_000_000 });
  });

  it("never returns NaN, Infinity or a negative zero", () => {
    const cases: Partial<BreakEvenInput>[] = [
      { price: 0, variableCost: 0 },
      { fixedCosts: 0, price: 0, variableCost: 0 },
      { price: 15 },
      { fixedCosts: 0, price: 10 },
    ];
    for (const overrides of cases) {
      const values = Object.values(calculateBreakEven(input(overrides))).filter(
        (value) => typeof value === "number",
      );
      for (const value of values) {
        expect(Number.isFinite(value)).toBe(true);
        expect(Object.is(value, -0)).toBe(false);
      }
    }
  });
});

describe("validateBreakEven", () => {
  it("accepts the defaults and the boundaries", () => {
    expect(validateBreakEven(input({}))).toEqual([]);
    expect(validateBreakEven(input({ fixedCosts: 0, price: MAX_AMOUNT }))).toEqual([]);
  });

  it("names every invalid amount with its code", () => {
    expect(
      validateBreakEven(
        input({ fixedCosts: Number.NaN, price: -1, variableCost: 10.555, targetProfit: 1e9 + 1 }),
      ),
    ).toEqual([
      { key: "fixedCosts", code: "number" },
      { key: "price", code: "range" },
      { key: "variableCost", code: "decimals" },
      { key: "targetProfit", code: "range" },
    ]);
    expect(validateBreakEven(input({ price: 1.5, currency: "JPY" }))).toEqual([
      { key: "price", code: "decimals" },
    ]);
    expect(validateBreakEven(input({ price: 1.2345, currency: "KWD" }))).toEqual([
      { key: "price", code: "decimals" },
    ]);
    expect(validateBreakEven(input({ currency: "XXX" }))).toEqual([
      { key: "currency", code: "choice" },
    ]);
  });

  it("reports sales too large to hold exactly on the price, and calculate throws", () => {
    // A one-cent contribution on a price of 1,000,000,000: 2 × 10^22 cents in sales.
    const huge = input({
      fixedCosts: MAX_AMOUNT,
      targetProfit: MAX_AMOUNT,
      price: MAX_AMOUNT,
      variableCost: 999_999_999.99,
      currency: "USD",
    });
    expect(validateBreakEven(huge)).toEqual([{ key: "price", code: "total" }]);
    expect(() => calculateBreakEven(huge)).toThrow(RangeError);
    expect(() => calculateBreakEven(input({ price: -1 }))).toThrow(/"price" \(range\)/);
  });

  it("bounds the sales so the major-unit figure stays exact to the minor unit", () => {
    // 8,000,040,000,200,001 cents is under MAX_SAFE_INTEGER, but as dollars a double can't hold
    // the last cent: over the bound of 90,071,992,547,409 cents (MAX_SAFE_INTEGER / 100).
    const over = input({
      fixedCosts: 400_000_000.01,
      price: 2000.01,
      variableCost: 2000,
      currency: "USD",
    });
    expect(validateBreakEven(over)).toEqual([{ key: "price", code: "total" }]);
    // The largest case under the bound at this price (Python decimal): 901 units × 999,689,151.46
    // = 900,719,925,465.46 (90,071,992,546,546 cents); a 902nd unit goes over.
    const top = { price: 999_689_151.46, variableCost: 999_689_151.45, currency: "USD" };
    expect(calculateBreakEven(input({ ...top, fixedCosts: 9.01 }))).toMatchObject({
      kind: "units",
      units: 901,
      sales: 900_719_925_465.46,
    });
    expect(validateBreakEven(input({ ...top, fixedCosts: 9.02 }))).toEqual([
      { key: "price", code: "total" },
    ]);
  });

  it("takes amounts to the currency's minor digits", () => {
    expect(amountRule("JPY")).toEqual({ min: 0, max: MAX_AMOUNT, decimals: 0 });
    expect(amountRule("KWD").decimals).toBe(3);
  });
});
