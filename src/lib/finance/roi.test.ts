import { describe, expect, it } from "vitest";
import {
  amountRule,
  calculateRoi,
  MAX_AMOUNT,
  type RoiInput,
  roundHalfUp,
  validateRoi,
} from "./roi";

// Expected values were computed independently with Python's decimal module (prec 60,
// ROUND_HALF_UP to 2 decimals): ROI = (returned − invested) / invested × 100; annualized =
// (returned / invested)^(12 / months) − 1, as exp(ln(x) × 12 / months). E.g. 13,500 / 10,000 over
// 36 months: 1.35^(1/3) − 1 = 10.5216…% → 10.52 %.

const input = (overrides: Partial<RoiInput>): RoiInput => ({
  invested: 10_000,
  returned: 13_500,
  years: 3,
  months: 0,
  currency: "EUR",
  ...overrides,
});

describe("calculateRoi", () => {
  it("gives the gain, the ROI and the annualized ROI", () => {
    expect(calculateRoi(input({}))).toEqual({ gain: 3500, roi: 35, annual: 10.52, months: 36 });
  });

  it("shows a loss as a negative gain and ROI", () => {
    expect(calculateRoi(input({ returned: 8000, years: 2 }))).toEqual({
      gain: -2000,
      roi: -20,
      annual: -10.56,
      months: 24,
    });
    expect(calculateRoi(input({ returned: 0, years: 1 }))).toEqual({
      gain: -10_000,
      roi: -100,
      annual: -100,
      months: 12,
    });
  });

  it("rounds the ROI half up, away from zero, not to even", () => {
    // 0.01 / 8 = 0.125 %: 0.13 (half even would give 0.12); −0.125 % gives −0.13.
    expect(calculateRoi(input({ invested: 8, returned: 8.01, years: 0 })).roi).toBe(0.13);
    expect(calculateRoi(input({ invested: 8, returned: 7.99, years: 0 })).roi).toBe(-0.13);
  });

  it("annualizes only from 12 months on", () => {
    const at = (months: number) =>
      calculateRoi(input({ invested: 1000, returned: 1100, years: 0, months }));
    expect(at(11)).toEqual({ gain: 100, roi: 10, annual: null, months: 11 });
    expect(at(0).annual).toBeNull();
    expect(calculateRoi(input({ invested: 1000, returned: 1100, years: 1 })).annual).toBe(10);
    // 18 months: 1.21^(2/3) − 1 = 13.5508…%.
    const span = calculateRoi(input({ invested: 1000, returned: 1210, years: 1, months: 6 }));
    expect(span).toEqual({ gain: 210, roi: 21, annual: 13.55, months: 18 });
    // Six months: the ROI, but no yearly figure.
    expect(calculateRoi(input({ years: 0, months: 6 })).annual).toBeNull();
  });

  it("works in whole yen and in fils", () => {
    expect(
      calculateRoi(input({ invested: 150_000, returned: 172_500, years: 0, currency: "JPY" })),
    ).toMatchObject({ gain: 22_500, roi: 15 });
    expect(
      calculateRoi(input({ invested: 1.234, returned: 2.468, years: 0, currency: "KWD" })),
    ).toMatchObject({ gain: 1.234, roi: 100 });
  });

  it("handles the largest amounts exactly", () => {
    expect(
      calculateRoi(input({ invested: 0.01, returned: MAX_AMOUNT, years: 0, currency: "USD" })),
    ).toEqual({ gain: 999_999_999.99, roi: 9_999_999_999_900, annual: null, months: 0 });
    expect(
      calculateRoi(input({ invested: 0.002, returned: MAX_AMOUNT, years: 0, currency: "KWD" })),
    ).toMatchObject({ gain: 999_999_999.998, roi: 49_999_999_999_900 });
    expect(calculateRoi(input({ invested: MAX_AMOUNT, returned: MAX_AMOUNT, years: 100 }))).toEqual(
      { gain: 0, roi: 0, annual: 0, months: 1200 },
    );
  });

  it("never returns NaN, Infinity or a negative zero", () => {
    for (const overrides of [
      { returned: 10_000 },
      { returned: 0 },
      { returned: 10_000, years: 0, months: 11 },
    ]) {
      for (const value of Object.values(calculateRoi(input(overrides)))) {
        if (value === null) continue;
        expect(Number.isFinite(value)).toBe(true);
        expect(Object.is(value, -0)).toBe(false);
      }
    }
  });
});

describe("roundHalfUp (the annualized ROI)", () => {
  it("rounds the decimal the double stands for, so a tie goes up", () => {
    // 1.005 and 1.015 are stored just below the tie: Math.round(x * 100) / 100 gives 1 and 1.01.
    expect(Math.round(1.005 * 100) / 100).toBe(1);
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(roundHalfUp(1.015, 2)).toBe(1.02);
    expect(roundHalfUp(-1.005, 2)).toBe(-1.01);
    expect(roundHalfUp(10.5216, 2)).toBe(10.52);
    expect(roundHalfUp(99.995, 2)).toBe(100);
  });

  it("gives 0, never -0, for values that round to nothing", () => {
    expect(Object.is(roundHalfUp(-0.004, 2), 0)).toBe(true);
    expect(Object.is(roundHalfUp(-1e-9, 2), 0)).toBe(true);
    expect(roundHalfUp(0.005, 2)).toBe(0.01);
  });
});

describe("validateRoi", () => {
  it("accepts the defaults and the boundaries", () => {
    expect(validateRoi(input({}))).toEqual([]);
    expect(validateRoi(input({ returned: 0, years: 100, months: 11 }))).toEqual([]);
  });

  it("reports an amount invested of 0 as `zero`, and calculate throws", () => {
    expect(validateRoi(input({ invested: 0 }))).toEqual([{ key: "invested", code: "zero" }]);
    expect(() => calculateRoi(input({ invested: 0 }))).toThrow(/"invested" \(zero\)/);
  });

  it("names every invalid input with its code", () => {
    expect(
      validateRoi(input({ invested: Number.NaN, returned: 10.555, years: 101, months: 2.5 })),
    ).toEqual([
      { key: "invested", code: "number" },
      { key: "returned", code: "decimals" },
      { key: "years", code: "range" },
      { key: "months", code: "decimals" },
    ]);
    expect(validateRoi(input({ invested: -1, returned: 1e9 + 1, years: 1.5, months: 12 }))).toEqual(
      [
        { key: "invested", code: "range" },
        { key: "returned", code: "range" },
        { key: "years", code: "decimals" },
        { key: "months", code: "range" },
      ],
    );
    expect(validateRoi(input({ invested: 1.5, currency: "JPY" }))).toEqual([
      { key: "invested", code: "decimals" },
    ]);
    expect(validateRoi(input({ currency: "XXX" }))).toEqual([{ key: "currency", code: "choice" }]);
  });

  it("reports an ROI too large to hold exactly on the amount invested", () => {
    // 0.001 KWD to 1,000,000,000 KWD: 9,999,999,999,990,000 hundredths of a percent.
    const huge = input({ invested: 0.001, returned: MAX_AMOUNT, years: 0, currency: "KWD" });
    expect(validateRoi(huge)).toEqual([{ key: "invested", code: "total" }]);
    expect(() => calculateRoi(huge)).toThrow(RangeError);
  });

  it("takes amounts to the currency's minor digits", () => {
    expect(amountRule("JPY")).toEqual({ min: 0, max: MAX_AMOUNT, decimals: 0 });
    expect(amountRule("KWD").decimals).toBe(3);
  });
});
