import { describe, expect, it } from "vitest";
import { calculateLoan } from "./loan";
import { calculateMortgage, type MortgageInput, validateMortgage } from "./mortgage";

// Expected values were worked out outside the engine with Python's decimal module, following the
// loan method: level payment rounded up to the cent, interest rounded half up per month,
// the last payment clears the balance. 300,000 with 20 % down borrows 240,000.

const base: MortgageInput = {
  homePrice: 300_000,
  downPayment: 20,
  downPaymentMode: "percent",
  annualRate: 6,
  termYears: 25,
  propertyTax: 0,
  homeInsurance: 0,
  otherCosts: 0,
  extraPayment: 0,
  firstPaymentDate: "2027-01-01",
  currency: "USD",
};

describe("calculateMortgage", () => {
  it("borrows the price minus a percentage down payment", () => {
    const result = calculateMortgage(base);
    expect(result.downPayment).toBe(60_000);
    expect(result.downPaymentPercent).toBe(20);
    expect(result.loanAmount).toBe(240_000);
    expect(result.loanToValue).toBe(80);
    expect(result.loan.payment).toBe(1546.33);
    expect(result.loan.totalInterest).toBe(223_894.53);
    expect(result.loan.periods).toBe(300);
    expect(result.loan.finalPayment).toBe(1541.86);
    expect(result.loan.payoffDate).toBe("2051-12-01");
  });

  it("gives the same loan for the same down payment entered as an amount", () => {
    const byAmount = calculateMortgage({ ...base, downPayment: 60_000, downPaymentMode: "amount" });
    const byPercent = calculateMortgage(base);
    expect(byAmount).toEqual(byPercent);
  });

  it("is the loan engine's schedule for the loan amount, monthly, over the years", () => {
    const { loan } = calculateMortgage({ ...base, extraPayment: 200 });
    expect(loan).toEqual(
      calculateLoan({
        principal: 240_000,
        annualRate: 6,
        termMonths: 300,
        frequency: "monthly",
        currency: "USD",
        extraPayment: 200,
        firstPaymentDate: "2027-01-01",
      }),
    );
    expect(loan.periods).toBe(233);
    expect(loan.totalInterest).toBe(166_877.83);
  });

  it("adds the monthly costs to the payment without amortizing them", () => {
    const plain = calculateMortgage(base);
    const result = calculateMortgage({
      ...base,
      propertyTax: 250,
      homeInsurance: 80.5,
      otherCosts: 120.25,
    });
    expect(result.monthlyCosts).toBe(450.75);
    expect(result.totalMonthlyPayment).toBe(1997.08);
    expect(result.loan).toEqual(plain.loan);
  });

  it("rounds a percentage down payment half up to the minor unit", () => {
    // 12.5 % of 333,333.33 is 41,666.66625: 41,666.67.
    const result = calculateMortgage({ ...base, homePrice: 333_333.33, downPayment: 12.5 });
    expect(result.downPayment).toBe(41_666.67);
    expect(result.loanAmount).toBe(291_666.66);
    // JPY has no minor unit: 10 % of 45,678,901 yen is 4,567,890.1, so 4,567,890.
    const yen = calculateMortgage({
      ...base,
      homePrice: 45_678_901,
      downPayment: 10,
      currency: "JPY",
    });
    expect(yen.downPayment).toBe(4_567_890);
    expect(Number.isInteger(yen.loan.payment)).toBe(true);
  });

  it("allows no down payment and a 40-year term", () => {
    const result = calculateMortgage({ ...base, downPayment: 0, termYears: 40 });
    expect(result.loanAmount).toBe(300_000);
    expect(result.loanToValue).toBe(100);
    expect(result.loan.periods).toBe(480);
  });
});

describe("validateMortgage", () => {
  it("accepts the base input", () => {
    expect(validateMortgage(base)).toEqual([]);
  });

  it("reports a down payment that leaves nothing to borrow", () => {
    expect(validateMortgage({ ...base, downPayment: 100 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(validateMortgage({ ...base, downPayment: 300_000, downPaymentMode: "amount" })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(
      validateMortgage({ ...base, downPayment: 299_999.99, downPaymentMode: "amount" }),
    ).toEqual([]);
  });

  it("needs a loan of at least the engine's smallest principal, in 3-decimal currencies too", () => {
    // KWD has 3 decimals: 10 − 9.995 leaves 5 fils, below the engine's 0.010 (10 fils).
    const kwd = { ...base, currency: "KWD", homePrice: 10, downPaymentMode: "amount" as const };
    expect(validateMortgage({ ...kwd, downPayment: 9.995 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(() => calculateMortgage({ ...kwd, downPayment: 9.995 })).toThrow(/"downPayment"/);
    expect(calculateMortgage({ ...kwd, downPayment: 9.99 }).loanAmount).toBe(0.01);
    // BHD has 3 decimals too: 50 % of a 0.010 BHD price leaves 5 fils, refused the same way.
    expect(
      validateMortgage({ ...base, currency: "BHD", homePrice: 0.01, downPayment: 50 }),
    ).toEqual([{ key: "downPayment", code: "exceeds" }]);
  });

  it("needs at least one minor unit to borrow in a currency without decimals", () => {
    // JPY: 0.01 rounds to 0 yen, so a 100 % down payment leaves a loan of 0, which can't be amortized.
    const jpy = { ...base, currency: "JPY", homePrice: 40_000_000 };
    expect(validateMortgage({ ...jpy, downPayment: 100 })).toEqual([
      { key: "downPayment", code: "exceeds" },
    ]);
    expect(
      validateMortgage({ ...jpy, downPayment: 40_000_000, downPaymentMode: "amount" }),
    ).toEqual([{ key: "downPayment", code: "exceeds" }]);
    expect(
      calculateMortgage({ ...jpy, downPayment: 39_999_999, downPaymentMode: "amount" }).loanAmount,
    ).toBe(1);
    // A price that rounds to 0 yen is the price's issue, not the down payment's.
    expect(validateMortgage({ ...jpy, homePrice: 0.4, downPayment: 0 })).toEqual([
      { key: "homePrice", code: "range" },
    ]);
  });

  it("checks the down payment against its mode", () => {
    expect(validateMortgage({ ...base, downPayment: 100.5 })).toEqual([
      { key: "downPayment", code: "range" },
    ]);
    expect(validateMortgage({ ...base, downPayment: 12.3456 })).toEqual([
      { key: "downPayment", code: "decimals" },
    ]);
    expect(validateMortgage({ ...base, downPaymentMode: "share" as never })).toEqual([
      { key: "downPaymentMode", code: "choice" },
    ]);
  });

  it("reports every invalid field, the loan engine's included, in input order", () => {
    expect(
      validateMortgage({
        ...base,
        homePrice: Number.NaN,
        termYears: 41,
        propertyTax: -1,
        annualRate: 101,
        firstPaymentDate: "2027-02-30",
        currency: "XYZ",
      }),
    ).toEqual([
      { key: "homePrice", code: "number" },
      { key: "termYears", code: "range" },
      { key: "propertyTax", code: "range" },
      { key: "annualRate", code: "range" },
      { key: "currency", code: "choice" },
      { key: "firstPaymentDate", code: "date" },
    ]);
    expect(validateMortgage({ ...base, termYears: 2.5 })).toEqual([
      { key: "termYears", code: "decimals" },
    ]);
  });

  it("throws on invalid input, naming the fields", () => {
    expect(() => calculateMortgage({ ...base, downPayment: 100 })).toThrow(
      /Mortgage input: "downPayment" \(exceeds\)/,
    );
  });
});
