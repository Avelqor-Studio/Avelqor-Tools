import { describe, expect, it } from "vitest";
import { loadTaxRates } from "../../data/tax-rates";
import {
  amountRule,
  calculateVat,
  MAX_AMOUNT,
  rateIssue,
  rateText,
  type VatInput,
  validateVat,
  vatFraction,
} from "./vat";

// Expected values were computed independently with exact rational arithmetic on the decimal
// strings (a BigInt script outside src/ that shares no code with vat.ts; Python is not installed
// on the machine that wrote these tests), ROUND_HALF_UP on the VAT amount: VAT = amount × rate / 100
// (Add) or amount × rate / (100 + rate) (Remove), net and gross by adding or subtracting it.
// Rates written as literals here are test inputs, not tax rates; the dataset's rates are read from
// the dataset itself.

const input = (overrides: Partial<VatInput>): VatInput => ({
  mode: "add",
  amount: 100,
  rate: "20",
  currency: "GBP",
  ...overrides,
});

type Case = readonly [VatInput["mode"], number, string, string, number, number, number];

// [mode, amount, rate (test input), currency, net, VAT, gross]
const CASES: readonly Case[] = [
  ["add", 100, "20", "GBP", 100, 20, 120],
  ["remove", 120, "20", "GBP", 100, 20, 120],
  // 1.15 × 10 % = 0.115 exactly: half up gives 0.12; in floating point 0.115 is 0.11499…, which
  // rounds to 0.11.
  ["add", 1.15, "10", "GBP", 1.15, 0.12, 1.27],
  // 0.025 exactly: half up 0.03, half to even 0.02.
  ["add", 0.25, "10", "GBP", 0.25, 0.03, 0.28],
  // Remove at 20 %: 0.03 / 6 = 0.005 exactly: half up 0.01, half to even 0.00.
  ["remove", 0.03, "20", "GBP", 0.02, 0.01, 0.03],
  // A rate with three decimals.
  ["add", 100, "9.975", "EUR", 100, 9.98, 109.98],
  ["remove", 109.98, "9.975", "EUR", 100, 9.98, 109.98],
  ["remove", 0.21, "9.975", "EUR", 0.19, 0.02, 0.21],
  // 0 % and 100 %.
  ["add", 100, "0", "GBP", 100, 0, 100],
  ["remove", 100, "0", "GBP", 100, 0, 100],
  ["add", 100, "100", "GBP", 100, 100, 200],
  ["remove", 200, "100", "GBP", 100, 100, 200],
  ["remove", 0.01, "100", "GBP", 0, 0.01, 0.01],
  // Currencies without minor units: 99.9 yen rounds to 100.
  ["add", 999, "10", "JPY", 999, 100, 1099],
  ["remove", 1100, "10", "JPY", 1000, 100, 1100],
  ["remove", 1099, "8", "JPY", 1018, 81, 1099],
  ["add", 1001, "24", "ISK", 1001, 240, 1241],
  // Three decimals: 0.1234 → 0.123; 0.0005 → 0.001 (a tie).
  ["add", 1.234, "10", "BHD", 1.234, 0.123, 1.357],
  ["add", 0.005, "10", "BHD", 0.005, 0.001, 0.006],
  ["remove", 1.1, "10", "BHD", 1, 0.1, 1.1],
  // The largest amounts at the largest rates: 10^12 minor units × 999,999 is past 2^53.
  ["add", MAX_AMOUNT, "99.9999", "GBP", MAX_AMOUNT, 999_999_000, 1_999_999_000],
  ["remove", MAX_AMOUNT, "99.9999", "GBP", 500_000_250, 499_999_750, MAX_AMOUNT],
  ["add", MAX_AMOUNT, "99.9999", "BHD", MAX_AMOUNT, 999_999_000, 1_999_999_000],
  ["remove", MAX_AMOUNT, "99.9999", "BHD", 500_000_250, 499_999_750, MAX_AMOUNT],
  ["remove", MAX_AMOUNT, "100", "JPY", 500_000_000, 500_000_000, MAX_AMOUNT],
  ["add", 999_999_999.999, "33.3333", "BHD", 999_999_999.999, 333_333_000, 1_333_332_999.999],
  ["remove", 120, "5", "GBP", 114.29, 5.71, 120],
  // The common mistake on the page: 20 % of a gross 120 is 24, not the VAT in it.
  ["add", 120, "20", "GBP", 120, 24, 144],
];

describe("calculateVat", () => {
  it.each(CASES)("%s %d at %s%% in %s", (mode, amount, rate, currency, net, vat, gross) => {
    expect(calculateVat({ mode, amount, rate, currency })).toEqual({ net, vat, gross });
  });

  it("keeps net + VAT = gross exactly, in minor units, across amounts and rates", () => {
    const rates = ["0", "2.1", "5", "5.5", "9.975", "13.5", "20", "25.5", "99.9999", "100"];
    for (const currency of ["JPY", "GBP", "BHD"] as const) {
      const scale = 10 ** amountRule(currency).max.toString().length;
      for (const rate of rates)
        for (let step = 0; step < 400; step += 1) {
          const minor = (step * 7_919 + step ** 3) % scale;
          const amount = minor / 10 ** (amountRule(currency).decimals ?? 0);
          for (const mode of ["add", "remove"] as const) {
            const result = calculateVat({ mode, amount, rate, currency });
            const digits = 10 ** (amountRule(currency).decimals ?? 0);
            expect(Math.round(result.net * digits) + Math.round(result.vat * digits)).toBe(
              Math.round(result.gross * digits),
            );
            expect(mode === "add" ? result.net : result.gross).toBe(amount);
            expect(Object.is(result.vat, -0)).toBe(false);
          }
        }
    }
  });

  it("throws on invalid input instead of returning NaN or Infinity", () => {
    expect(() => calculateVat(input({ amount: Number.NaN }))).toThrow(RangeError);
    expect(() => calculateVat(input({ rate: "101" }))).toThrow('"rate" (choice)');
    expect(() => calculateVat(input({ currency: "XXX" }))).toThrow('"currency" (choice)');
  });
});

describe("validateVat", () => {
  it("accepts the defaults", () => {
    expect(validateVat(input({}))).toEqual([]);
  });

  it.each([
    [{ amount: Number.NaN }, "amount", "number"],
    [{ amount: Number.POSITIVE_INFINITY }, "amount", "number"],
    [{ amount: -0.01 }, "amount", "range"],
    [{ amount: MAX_AMOUNT + 1 }, "amount", "range"],
    [{ amount: 10.555 }, "amount", "decimals"],
    [{ amount: 1.5, currency: "JPY" }, "amount", "decimals"],
    [{ amount: 1.2345, currency: "BHD" }, "amount", "decimals"],
    [{ mode: "both" as VatInput["mode"] }, "mode", "choice"],
    [{ currency: "XXX" }, "currency", "choice"],
    [{ rate: "7.50" }, "rate", "choice"],
    [{ rate: "101" }, "rate", "choice"],
    [{ rate: "12.34567" }, "rate", "choice"],
    [{ rate: "" }, "rate", "choice"],
  ] as const)("reports %j as %s %s", (overrides, key, code) => {
    expect(validateVat(input(overrides))).toEqual([{ key, code }]);
  });

  it("takes 3 decimals in BHD and none in JPY", () => {
    expect(validateVat(input({ amount: 1.234, currency: "BHD" }))).toEqual([]);
    expect(validateVat(input({ amount: 1234, currency: "JPY" }))).toEqual([]);
  });
});

describe("typed rates", () => {
  it.each([
    [9.975, "9.975"],
    [20, "20"],
    [0, "0"],
    [100, "100"],
    [0.0001, "0.0001"],
    [25.5, "25.5"],
    [12.3456, "12.3456"],
  ])("writes %d as %j", (value, text) => {
    expect(rateText(value)).toBe(text);
    expect(rateIssue(value)).toBeUndefined();
  });

  it.each([
    [12.34567, "decimals"],
    [-1, "range"],
    [100.0001, "range"],
    [Number.NaN, "number"],
  ] as const)("refuses %d (%s)", (value, code) => {
    expect(rateText(value)).toBeUndefined();
    expect(rateIssue(value)).toBe(code);
  });
});

describe("the VAT fraction of a gross price", () => {
  it("is rate / (1 + rate) in lowest terms", () => {
    expect(vatFraction("20")).toEqual({ numerator: 1, denominator: 6 });
    expect(vatFraction("5")).toEqual({ numerator: 1, denominator: 21 });
    expect(vatFraction("0")).toEqual({ numerator: 0, denominator: 1 });
    expect(vatFraction("9.975")).toEqual({ numerator: 399, denominator: 4399 });
    expect(() => vatFraction("x")).toThrow(RangeError);
  });

  it("works on every rate of the dataset", async () => {
    const dataset = await loadTaxRates();
    for (const row of dataset.rates) {
      const { numerator, denominator } = vatFraction(row.rate);
      expect(Number.isInteger(numerator) && Number.isInteger(denominator)).toBe(true);
      expect(calculateVat(input({ rate: row.rate, currency: row.currency }))).toBeDefined();
    }
  });
});
