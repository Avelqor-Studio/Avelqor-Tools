import { describe, expect, it } from "vitest";
import { calculateDividend, type DividendInput, validateDividend } from "./dividend";

const input = (overrides: Partial<DividendInput> = {}): DividendInput => ({
  initialAmount: 10_000,
  monthlyContribution: 0,
  dividendYield: 4,
  dividendGrowth: 0,
  priceGrowth: 0,
  years: 3,
  frequency: "annual",
  reinvest: false,
  dividendTax: 0,
  ...overrides,
});

describe("calculateDividend", () => {
  it("pays the yield on the starting amount each year when the dividends are kept", () => {
    // 4 % of 10,000 = 400 a year for 3 years.
    const result = calculateDividend(input());
    expect(result.totalDividends).toBeCloseTo(1200, 9);
    expect(result.cashDividends).toBeCloseTo(1200, 9);
    expect(result.holdingValue).toBeCloseTo(10_000, 9);
    expect(result.finalValue).toBeCloseTo(11_200, 9);
    expect(result.finalYearDividends).toBeCloseTo(400, 9);
    expect(result.yieldOnCost).toBeCloseTo(4, 9);
    expect(result.yearly.map((row) => row.value)).toEqual([
      expect.closeTo(10_400, 9),
      expect.closeTo(10_800, 9),
      expect.closeTo(11_200, 9),
    ]);
  });

  it("compounds the dividends when they are reinvested", () => {
    // 10,000 × 1.04³ = 11,248.64; the dividends are 400 + 416 + 432.64 = 1,248.64.
    const result = calculateDividend(input({ reinvest: true }));
    expect(result.finalValue).toBeCloseTo(11_248.64, 9);
    expect(result.cashDividends).toBe(0);
    expect(result.totalDividends).toBeCloseTo(1248.64, 9);
    expect(result.finalYearDividends).toBeCloseTo(432.64, 9);
    // 11,248.64 − 11,200 either way round.
    expect(result.reinvestDifference).toBeCloseTo(48.64, 9);
    expect(calculateDividend(input()).reinvestDifference).toBeCloseTo(48.64, 9);
  });

  it("splits the yearly dividend into equal payments", () => {
    // Quarterly at 1 % each, reinvested: 10,000 × 1.01⁴ = 10,406.0401.
    const result = calculateDividend(input({ years: 1, frequency: "quarterly", reinvest: true }));
    expect(result.finalValue).toBeCloseTo(10_406.0401, 9);
    // Kept: 4 × 100 whatever the frequency.
    const kept = calculateDividend(input({ years: 1, frequency: "monthly" }));
    expect(kept.totalDividends).toBeCloseTo(400, 9);
  });

  it("raises the dividend each year by the dividend growth", () => {
    // 400, 440, 484.
    const result = calculateDividend(input({ dividendGrowth: 10 }));
    expect(result.yearly.map((row) => row.dividends)).toEqual([
      expect.closeTo(400, 9),
      expect.closeTo(440, 9),
      expect.closeTo(484, 9),
    ]);
    expect(result.yieldOnCost).toBeCloseTo(4.84, 9);
    // −100 % stops the dividend after the first year.
    expect(calculateDividend(input({ dividendGrowth: -100 })).totalDividends).toBeCloseTo(400, 9);
  });

  it("grows the share price, and reinvested dividends buy fewer shares as it rises", () => {
    // No dividend: 10,000 × 1.05¹⁰.
    expect(
      calculateDividend(input({ dividendYield: 0, priceGrowth: 5, years: 10 })).finalValue,
    ).toBeCloseTo(10_000 * 1.05 ** 10, 6);
    // The price doubles in the year; the dividend is 10 % of the starting price: 1,000 shares get
    // 100, which buys 50 shares at 2. 1,050 shares × 2 = 2,100.
    const doubled = calculateDividend(
      input({ initialAmount: 1000, dividendYield: 10, priceGrowth: 100, years: 1, reinvest: true }),
    );
    expect(doubled.finalValue).toBeCloseTo(2100, 6);
    expect(doubled.totalDividends).toBeCloseTo(100, 9);
  });

  it("takes the tax from each payment", () => {
    // 25 % of 400 a year.
    const result = calculateDividend(input({ dividendTax: 25 }));
    expect(result.totalDividends).toBeCloseTo(900, 9);
    expect(result.totalTax).toBeCloseTo(300, 9);
    expect(result.finalYearDividends).toBeCloseTo(300, 9);
    // The yield on cost is before tax.
    expect(result.yieldOnCost).toBeCloseTo(4, 9);
  });

  it("buys with each contribution at the end of the month, after that month's payment", () => {
    // 1 % a month on the shares held before the month's contribution: 0 + 1 + 2 + … + 11 = 66.
    const result = calculateDividend(
      input({
        initialAmount: 0,
        monthlyContribution: 100,
        dividendYield: 12,
        years: 1,
        frequency: "monthly",
      }),
    );
    expect(result.totalDividends).toBeCloseTo(66, 9);
    expect(result.totalInvested).toBe(1200);
    expect(result.finalValue).toBeCloseTo(1266, 9);
    expect(result.yearly[0]?.contributions).toBe(1200);
  });

  it("lists the money paid in by year, the starting amount in year 1", () => {
    const result = calculateDividend(input({ monthlyContribution: 50 }));
    expect(result.yearly.map((row) => row.contributions)).toEqual([10_600, 600, 600]);
    expect(result.totalInvested).toBe(11_800);
  });

  it("gives zeros, not NaN, with nothing invested", () => {
    const result = calculateDividend(input({ initialAmount: 0 }));
    expect(result).toMatchObject({ finalValue: 0, totalDividends: 0, yieldOnCost: 0 });
  });

  it("stays finite at the largest inputs", () => {
    const result = calculateDividend(
      input({
        initialAmount: 1_000_000_000,
        monthlyContribution: 10_000_000,
        dividendYield: 100,
        dividendGrowth: 100,
        priceGrowth: 100,
        years: 100,
        frequency: "monthly",
        reinvest: true,
      }),
    );
    expect(Number.isFinite(result.finalValue)).toBe(true);
    expect(result.yearly).toHaveLength(100);
  });
});

describe("validateDividend", () => {
  it("accepts the defaults", () => {
    expect(validateDividend(input())).toEqual([]);
  });

  it("reports out-of-range, fractional and missing numbers and unknown choices", () => {
    expect(
      validateDividend(
        input({
          initialAmount: -1,
          dividendYield: 4.1234,
          dividendGrowth: 4.1234,
          priceGrowth: -100,
          years: 2.5,
          dividendTax: Number.NaN,
          frequency: "weekly" as DividendInput["frequency"],
        }),
      ),
    ).toEqual([
      { key: "initialAmount", code: "range" },
      { key: "dividendGrowth", code: "decimals" },
      { key: "priceGrowth", code: "range" },
      { key: "years", code: "decimals" },
      { key: "dividendTax", code: "number" },
      { key: "frequency", code: "choice" },
    ]);
  });

  it("reports a result that is not a finite number on the years", () => {
    // A fixed dividend reinvested while the price falls 99 % a year buys ever more shares, past
    // the largest double within 10 years; the check covers either choice and any tax.
    const collapse = { priceGrowth: -99, years: 10, frequency: "quarterly" } as const;
    for (const overrides of [
      { reinvest: true },
      { reinvest: true, dividendTax: 15 },
      { reinvest: false },
    ]) {
      expect(validateDividend(input({ ...collapse, ...overrides }))).toEqual([
        { key: "years", code: "total" },
      ]);
    }
    expect(() => calculateDividend(input({ ...collapse, reinvest: true }))).toThrow(RangeError);
    // Shorter, the same fall stays finite in every amount.
    const short = calculateDividend(
      input({ ...collapse, years: 3, reinvest: true, dividendTax: 15 }),
    );
    const amounts = [
      short.finalValue,
      short.totalDividends,
      short.totalTax,
      short.reinvestDifference,
      ...short.yearly.flatMap((row) => [row.contributions, row.dividends, row.value]),
    ];
    expect(amounts.every(Number.isFinite)).toBe(true);
  });

  it("throws on invalid input", () => {
    expect(() => calculateDividend(input({ years: 0 }))).toThrow(RangeError);
  });
});
