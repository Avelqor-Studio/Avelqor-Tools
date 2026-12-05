import { describe, expect, it } from "vitest";
import { calculate } from "./compound";
import { toFixedMinor } from "./currency";
import { calculateInvestment, type InvestmentInput, validateInvestment } from "./investment";

// Expected values are written as the formula that gives them: a lump sum grows by (1 + r)^t with
// an effective annual return, a yearly fee multiplies each year's factor by (1 − f), and today's
// money divides by (1 + π)^t. Contributions are checked against the spreadsheet FV closed form.

const base: InvestmentInput = {
  initialAmount: 10_000,
  monthlyContribution: 0,
  annualReturn: 6,
  years: 20,
  months: 0,
  timing: "end",
  contributionIncrease: 0,
  annualFee: 0,
  inflation: 0,
};

const run = (changes: Partial<InvestmentInput>) => calculateInvestment({ ...base, ...changes });
const cents = (value: number) => toFixedMinor(value, 2);

describe("calculateInvestment", () => {
  it("grows a lump sum at the effective annual return: 10,000 × 1.06^20", () => {
    const result = run({});
    expect(result.finalBalance).toBeCloseTo(10_000 * 1.06 ** 20, 6);
    expect(cents(result.finalBalance)).toBe("32071.35");
    expect(result.totalContributions).toBe(10_000);
    expect(result.totalGrowth).toBeCloseTo(result.finalBalance - 10_000, 9);
    expect(result.feeCost).toBe(0);
    expect(result.yearly).toHaveLength(20);
  });

  it("equals the compound interest engine with annual compounding when there is no fee", () => {
    const input = { ...base, monthlyContribution: 250, months: 7, timing: "start" as const };
    const investment = calculateInvestment({ ...input, contributionIncrease: 3 });
    const compound = calculate({
      initialDeposit: input.initialAmount,
      monthlyContribution: 250,
      annualRate: 6,
      compounding: "annually",
      years: 20,
      months: 7,
      timing: "start",
      contributionIncrease: 3,
    });
    expect(investment.finalBalance).toBeCloseTo(compound.finalBalance, 6);
    expect(investment.totalContributions).toBeCloseTo(compound.totalContributions, 6);
  });

  it("adds monthly contributions as spreadsheet FV with the equivalent monthly rate", () => {
    const i = 1.06 ** (1 / 12) - 1;
    const growth = (1 + i) ** 240;
    const result = run({ monthlyContribution: 200 });
    expect(result.finalBalance).toBeCloseTo(10_000 * growth + (200 * (growth - 1)) / i, 6);
    expect(result.totalContributions).toBe(10_000 + 200 * 240);
  });

  it("takes the yearly fee off each year's growth and reports what it costs", () => {
    const result = run({ annualFee: 1 });
    expect(result.finalBalance).toBeCloseTo(10_000 * (1.06 * 0.99) ** 20, 6);
    expect(result.feeCost).toBeCloseTo(10_000 * 1.06 ** 20 - 10_000 * (1.06 * 0.99) ** 20, 6);
    // A fee above the return shrinks the balance; nothing throws.
    const shrinking = run({ annualReturn: 0, annualFee: 2 });
    expect(shrinking.finalBalance).toBeCloseTo(10_000 * 0.98 ** 20, 6);
    expect(shrinking.totalGrowth).toBeLessThan(0);
  });

  it("shows the balance in today's money: divided by (1 + π)^t, row by row", () => {
    const result = run({ inflation: 2.5, months: 6, years: 2 });
    expect(result.realFinalBalance).toBeCloseTo(result.finalBalance / 1.025 ** 2.5, 8);
    expect(result.yearly.map((row) => row.year)).toEqual([1, 2, 3]);
    expect(result.yearly[0]?.realBalance).toBeCloseTo((result.yearly[0]?.balance ?? 0) / 1.025, 8);
    expect(result.yearly[2]?.realBalance).toBeCloseTo(result.realFinalBalance, 8);
    expect(run({}).realFinalBalance).toBe(run({}).finalBalance);
  });

  it("keeps 0 % exact: the balance is what was paid in", () => {
    const result = run({ annualReturn: 0, monthlyContribution: 100, contributionIncrease: 10 });
    expect(result.totalGrowth).toBe(0);
    expect(result.finalBalance).toBe(result.totalContributions);
  });
});

describe("validateInvestment", () => {
  it("accepts the defaults and reports each bad field", () => {
    expect(validateInvestment(base)).toEqual([]);
    expect(
      validateInvestment({
        ...base,
        initialAmount: -1,
        annualReturn: 5.0000001,
        years: 0,
        annualFee: 10.5,
        inflation: Number.NaN,
        timing: "weekly" as InvestmentInput["timing"],
      }),
    ).toEqual([
      { key: "initialAmount", code: "range" },
      { key: "annualReturn", code: "decimals" },
      { key: "years", code: "range" },
      { key: "annualFee", code: "range" },
      { key: "inflation", code: "number" },
      { key: "timing", code: "choice" },
    ]);
    expect(() => run({ years: 0 })).toThrow(RangeError);
  });
});
