import { describe, expect, it } from "vitest";
import { type CarLoanInput, calculateCarLoan, validateCarLoan } from "./car-loan";
import { calculateLoan } from "./loan";

// Expected values were worked out outside the engine with Python's decimal module (the loan
// engine's method). 30,000 with 8 % tax on the price minus a 5,000 trade-in (2,000 tax), 3,000 down:
// 24,000 financed.

const base: CarLoanInput = {
  vehiclePrice: 30_000,
  downPayment: 3_000,
  tradeIn: 5_000,
  salesTaxRate: 8,
  taxBase: "afterTradeIn",
  annualRate: 7,
  termMonths: 60,
  firstPaymentDate: "2027-01-01",
  currency: "USD",
};

describe("calculateCarLoan", () => {
  it("finances price plus tax minus down payment and trade-in", () => {
    const result = calculateCarLoan(base);
    expect(result.salesTax).toBe(2_000);
    expect(result.amountFinanced).toBe(24_000);
    expect(result.loan.payment).toBe(475.23);
    expect(result.loan.totalInterest).toBe(4_513.73);
    expect(result.loan.finalPayment).toBe(475.16);
    expect(result.loan.periods).toBe(60);
    // Price, tax and interest: 30,000 + 2,000 + 4,513.73.
    expect(result.totalCost).toBe(36_513.73);
  });

  it("taxes the full price when the trade-in does not reduce the tax", () => {
    const result = calculateCarLoan({ ...base, taxBase: "price" });
    expect(result.salesTax).toBe(2_400);
    expect(result.amountFinanced).toBe(24_400);
  });

  it("is the loan engine's monthly schedule for the amount financed", () => {
    const { loan } = calculateCarLoan(base);
    expect(loan).toEqual(
      calculateLoan({
        principal: 24_000,
        annualRate: 7,
        termMonths: 60,
        frequency: "monthly",
        currency: "USD",
        extraPayment: 0,
        firstPaymentDate: "2027-01-01",
      }),
    );
  });

  it("rounds the tax half up to the minor unit", () => {
    // 7.25 % of 19,999.99 is 1,449.999275: 1,450.00.
    const result = calculateCarLoan({
      ...base,
      vehiclePrice: 19_999.99,
      tradeIn: 0,
      downPayment: 0,
      salesTaxRate: 7.25,
    });
    expect(result.salesTax).toBe(1_450);
    expect(result.amountFinanced).toBe(21_449.99);
    // A trade-in worth more than the price leaves nothing to finance.
    expect(validateCarLoan({ ...base, tradeIn: 31_000, downPayment: 0 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
  });

  it("works with no tax, no down payment, no trade-in and a 0 % rate", () => {
    const result = calculateCarLoan({
      ...base,
      downPayment: 0,
      tradeIn: 0,
      salesTaxRate: 0,
      annualRate: 0,
      termMonths: 48,
    });
    expect(result.amountFinanced).toBe(30_000);
    expect(result.loan.payment).toBe(625);
    expect(result.loan.totalInterest).toBe(0);
    expect(result.totalCost).toBe(30_000);
  });
});

describe("validateCarLoan", () => {
  it("accepts the base input", () => {
    expect(validateCarLoan(base)).toEqual([]);
  });

  it("reports down payment and trade-in that cover the whole cost", () => {
    // 30,000 + 2,000 tax − 27,000 − 5,000 leaves 0.
    expect(validateCarLoan({ ...base, downPayment: 27_000 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(validateCarLoan({ ...base, downPayment: 26_999.99 })).toEqual([]);
  });

  it("needs a loan of at least the engine's smallest principal, in 3-decimal currencies too", () => {
    // BHD has 3 decimals: 20 − 19.995 leaves 5 fils, below the engine's 0.010 (10 fils).
    const bhd = { ...base, currency: "BHD", vehiclePrice: 20, tradeIn: 0, salesTaxRate: 0 };
    expect(validateCarLoan({ ...bhd, downPayment: 19.995 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(() => calculateCarLoan({ ...bhd, downPayment: 19.995 })).toThrow(/"downPayment"/);
    expect(calculateCarLoan({ ...bhd, downPayment: 19.99 }).amountFinanced).toBe(0.01);
  });

  it("needs at least one minor unit to finance in a currency without decimals", () => {
    // JPY: 3,000,000 + 10 % tax − 2,500,000 down − 800,000 trade-in leaves 0 yen.
    const jpy = {
      ...base,
      currency: "JPY",
      vehiclePrice: 3_000_000,
      salesTaxRate: 10,
      taxBase: "price" as const,
    };
    expect(validateCarLoan({ ...jpy, downPayment: 2_500_000, tradeIn: 800_000 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(
      calculateCarLoan({ ...jpy, downPayment: 2_499_999, tradeIn: 800_000 }).amountFinanced,
    ).toBe(1);
    expect(validateCarLoan({ ...jpy, vehiclePrice: 0.4, downPayment: 0, tradeIn: 0 })).toEqual([
      { key: "vehiclePrice", code: "range" },
    ]);
  });

  it("reports a loan over the engine's maximum on the price", () => {
    expect(
      validateCarLoan({
        ...base,
        vehiclePrice: 10_000_000_000,
        downPayment: 0,
        tradeIn: 0,
        salesTaxRate: 1,
      }),
    ).toEqual([{ key: "vehiclePrice", code: "total" }]);
  });

  it("reports every invalid field in input order", () => {
    expect(
      validateCarLoan({
        ...base,
        vehiclePrice: 0,
        tradeIn: Number.NaN,
        salesTaxRate: 5.1234,
        termMonths: 121,
        taxBase: "net" as never,
        annualRate: -1,
        firstPaymentDate: "",
      }),
    ).toEqual([
      { key: "vehiclePrice", code: "range" },
      { key: "tradeIn", code: "number" },
      { key: "salesTaxRate", code: "decimals" },
      { key: "termMonths", code: "range" },
      { key: "taxBase", code: "choice" },
      { key: "annualRate", code: "range" },
      { key: "firstPaymentDate", code: "date" },
    ]);
  });

  it("throws on invalid input, naming the fields", () => {
    expect(() => calculateCarLoan({ ...base, termMonths: 0 })).toThrow(
      /Car loan input: "termMonths" \(range\)/,
    );
  });
});
