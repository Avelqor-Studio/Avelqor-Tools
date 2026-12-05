import { describe, expect, it } from "vitest";
import { toMinor } from "./currency";
import { calculateLoan } from "./loan";
import {
  calculatePersonalLoan,
  internalRate,
  type PersonalLoanInput,
  validatePersonalLoan,
} from "./personal-loan";

// Expected values were worked out outside the engine with Python's decimal module: the loan engine's
// method for the schedule, and a 300-step bisection at 50 significant digits for the internal
// rate of the money received against the actual payments (last payment included).

const base: PersonalLoanInput = {
  amount: 10_000,
  annualRate: 12,
  termMonths: 36,
  fee: 5,
  feeMode: "percent",
  feeTreatment: "deducted",
  firstPaymentDate: "2027-01-01",
  currency: "USD",
};

describe("internalRate", () => {
  it("matches the spreadsheet RATE function", () => {
    // Microsoft's RATE example: 48 monthly payments of 200 on 8,000 is 9.24 % a year; the page
    // shows the monthly rate rounded to "1%", and 9.24 / 12 is 0.77 %
    // (https://support.microsoft.com/en-us/office/rate-function-9f665657-4a7e-4bb7-a030-83fc59e748ce).
    const rate = internalRate(
      8000,
      Array.from({ length: 48 }, () => 200),
    );
    expect(rate).toBeCloseTo(0.0077014724882, 12);
    expect(rate * 12 * 100).toBeCloseTo(9.2417669858, 8);
  });

  it("is 0 when the payments add up to the amount, and rejects less", () => {
    expect(
      internalRate(
        1200,
        Array.from({ length: 12 }, () => 100),
      ),
    ).toBe(0);
    expect(() => internalRate(1200, [100, 100])).toThrow(RangeError);
    expect(() => internalRate(0, [100])).toThrow(RangeError);
    expect(() => internalRate(100, [])).toThrow(RangeError);
  });

  it("finds a high rate as well as a low one", () => {
    // Pay 2 for 1 after one period: 100 % per period.
    expect(internalRate(1, [2])).toBeCloseTo(1, 12);
  });
});

describe("calculatePersonalLoan", () => {
  it("takes a deducted fee from the money received and prices it into the rate", () => {
    const result = calculatePersonalLoan(base);
    expect(result.fee).toBe(500);
    expect(result.amountReceived).toBe(9_500);
    expect(result.amountBorrowed).toBe(10_000);
    expect(result.loan.payment).toBe(332.15);
    expect(result.loan.finalPayment).toBe(331.85);
    expect(result.loan.totalInterest).toBe(1_957.1);
    expect(result.totalCost).toBe(2_457.1);
    expect(result.annualRateWithFee).toBeCloseTo(15.605268995, 6);
    expect(result.effectiveAnnualRate).toBeCloseTo(16.771251168, 6);
  });

  it("adds a financed fee to the loan, so interest is charged on it too", () => {
    const result = calculatePersonalLoan({ ...base, feeTreatment: "added" });
    expect(result.amountReceived).toBe(10_000);
    expect(result.amountBorrowed).toBe(10_500);
    expect(result.loan.payment).toBe(348.76);
    expect(result.loan.totalInterest).toBe(2_054.91);
    expect(result.totalCost).toBe(2_554.91);
    expect(result.annualRateWithFee).toBeCloseTo(15.42743132, 6);
    expect(result.effectiveAnnualRate).toBeCloseTo(16.566418623, 6);
  });

  it("takes a fee entered as an amount", () => {
    const byAmount = calculatePersonalLoan({ ...base, fee: 500, feeMode: "amount" });
    expect(byAmount).toEqual(calculatePersonalLoan(base));
  });

  it("without a fee, the rate with the fee is the entered rate up to the payment rounding", () => {
    const result = calculatePersonalLoan({ ...base, fee: 0 });
    expect(result.totalCost).toBe(result.loan.totalInterest);
    expect(result.annualRateWithFee).toBeCloseTo(11.99998693, 6);
    expect(result.effectiveAnnualRate).toBeCloseTo(12.682488432, 6);
  });

  it("gives a 0 % loan with a fee a positive rate", () => {
    const result = calculatePersonalLoan({
      ...base,
      amount: 6_000,
      annualRate: 0,
      termMonths: 12,
      fee: 300,
      feeMode: "amount",
    });
    expect(result.loan.payment).toBe(500);
    expect(result.loan.totalInterest).toBe(0);
    expect(result.totalCost).toBe(300);
    expect(result.annualRateWithFee).toBeCloseTo(9.577049133, 6);
  });

  it("discounts the actual payments: the schedule is worth the money received at that rate", () => {
    const result = calculatePersonalLoan({ ...base, currency: "KWD", amount: 7_777.777 });
    const rate = result.annualRateWithFee / 1200;
    const value = result.loan.schedule.reduce(
      (total, row, index) => total + toMinor(row.payment, "KWD") / (1 + rate) ** (index + 1),
      0,
    );
    expect(value).toBeCloseTo(toMinor(result.amountReceived, "KWD"), 6);
    expect(result.loan).toEqual(
      calculateLoan({
        principal: 7_777.777,
        annualRate: 12,
        termMonths: 36,
        frequency: "monthly",
        currency: "KWD",
        extraPayment: 0,
        firstPaymentDate: "2027-01-01",
      }),
    );
  });
});

describe("validatePersonalLoan", () => {
  it("accepts the base input", () => {
    expect(validatePersonalLoan(base)).toEqual([]);
  });

  it("reports a deducted fee that leaves nothing to receive", () => {
    expect(validatePersonalLoan({ ...base, fee: 100 })).toEqual([{ key: "fee", code: "exceeds" }]);
    expect(validatePersonalLoan({ ...base, fee: 10_000, feeMode: "amount" })).toEqual([
      { key: "fee", code: "exceeds" },
    ]);
    // Added to the loan, a 100 % fee is allowed: the money received is the loan amount.
    expect(validatePersonalLoan({ ...base, fee: 100, feeTreatment: "added" })).toEqual([]);
  });

  it("always borrows at least the engine's smallest principal, in 3-decimal currencies too", () => {
    // The amount's own rule is the engine's minimum, and the fee never lowers what is borrowed;
    // a deducted fee may leave as little as one minor unit paid out.
    const kwd = { ...base, currency: "KWD", amount: 0.01, feeMode: "amount" as const };
    expect(validatePersonalLoan({ ...kwd, amount: 0.009, fee: 0 })).toEqual([
      { key: "amount", code: "range" },
    ]);
    expect(calculatePersonalLoan({ ...kwd, fee: 0.009 }).amountReceived).toBe(0.001);
    expect(calculatePersonalLoan({ ...kwd, fee: 0.009 }).amountBorrowed).toBe(0.01);
    expect(validatePersonalLoan({ ...kwd, fee: 0.01 })).toEqual([{ key: "fee", code: "exceeds" }]);
  });

  it("reports an amount that rounds to nothing in a currency without decimals on the amount", () => {
    // JPY: 0.4 passes the 0.01 rule but is 0 yen; the fee is not the problem.
    const jpy = { ...base, currency: "JPY", fee: 0 };
    expect(validatePersonalLoan({ ...jpy, amount: 0.4 })).toEqual([
      { key: "amount", code: "range" },
    ]);
    expect(validatePersonalLoan({ ...jpy, amount: 0.4, feeTreatment: "added" })).toEqual([
      { key: "amount", code: "range" },
    ]);
    // A whole yen with no fee is a loan the engine takes.
    expect(calculatePersonalLoan({ ...jpy, amount: 1, termMonths: 1 }).amountBorrowed).toBe(1);
    // A fee taking all of it leaves nothing paid out.
    expect(
      validatePersonalLoan({ ...jpy, amount: 50_000, fee: 50_000, feeMode: "amount" }),
    ).toEqual([{ key: "fee", code: "exceeds" }]);
  });

  it("reports a loan over the engine's maximum once the fee is added", () => {
    expect(
      validatePersonalLoan({
        ...base,
        amount: 10_000_000_000,
        fee: 1,
        feeTreatment: "added",
      }),
    ).toEqual([{ key: "amount", code: "total" }]);
  });

  it("reports every invalid field in input order", () => {
    expect(
      validatePersonalLoan({
        ...base,
        amount: -5,
        termMonths: 241,
        fee: 100.5,
        feeTreatment: "later" as never,
        annualRate: Number.NaN,
        currency: "ANG",
      }),
    ).toEqual([
      { key: "amount", code: "range" },
      { key: "termMonths", code: "range" },
      { key: "fee", code: "range" },
      { key: "feeTreatment", code: "choice" },
      { key: "annualRate", code: "number" },
      { key: "currency", code: "choice" },
    ]);
    expect(validatePersonalLoan({ ...base, feeMode: "share" as never })).toEqual([
      { key: "feeMode", code: "choice" },
    ]);
  });

  it("throws on invalid input, naming the fields", () => {
    expect(() => calculatePersonalLoan({ ...base, fee: 100 })).toThrow(
      /Personal loan input: "fee" \(exceeds\)/,
    );
  });
});
