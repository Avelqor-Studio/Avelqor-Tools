import { describe, expect, it } from "vitest";
import { calculateLoan } from "../../lib/finance";
import { example } from "./example";

const inputs = {
  principal: 20_000,
  annualRate: 6,
  years: 5,
  frequency: "monthly",
  firstPaymentDate: "2026-02-01",
  currency: "USD",
};

describe("example", () => {
  it("returns the engine's figures without the schedule", () => {
    const { schedule, ...figures } = calculateLoan({
      principal: 20_000,
      annualRate: 6,
      termMonths: 60,
      frequency: "monthly",
      currency: "USD",
      extraPayment: 0,
      firstPaymentDate: "2026-02-01",
    });
    expect(schedule).toHaveLength(60);
    expect(example.compute(inputs)).toEqual(figures);
    expect(figures).toMatchObject({ payment: 386.66, payoffDate: "2031-01-01" });
  });

  it("shows what an extra payment saves", () => {
    const result = example.compute({ ...inputs, extraPayment: 100 }) as {
      periodsSaved: number;
      interestSaved: number;
    };
    expect(result.periodsSaved).toBeGreaterThan(0);
    expect(result.interestSaved).toBeGreaterThan(0);
  });

  it("names the input that is missing, unknown or of the wrong kind", () => {
    const { principal: _omitted, ...without } = inputs;
    expect(() => example.compute(without)).toThrow('"principal" must be a number');
    expect(() => example.compute({ ...inputs, term: 5 })).toThrow('"term" is not a loan');
    expect(() => example.compute({ ...inputs, frequency: "daily" })).toThrow('"frequency"');
    expect(() => example.compute({ ...inputs, currency: "ANG" })).toThrow('"currency"');
    expect(() => example.compute({ ...inputs, firstPaymentDate: 5 })).toThrow("must be text");
  });

  it("formats every money path as currency and the rate as a unit", () => {
    expect(example.formats?.["result.payment"]).toMatchObject({ style: "currency" });
    expect(example.formats?.["example.annualRate"]).toMatchObject({ style: "unit" });
  });
});
