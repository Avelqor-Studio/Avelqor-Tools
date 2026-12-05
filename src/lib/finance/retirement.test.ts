import { describe, expect, it } from "vitest";
import { calculateRetirement, type RetirementInput, validateRetirement } from "./retirement";
import { presentValue, realMonthlyRate, requiredContribution } from "./solve";

// Expected values: plain arithmetic at a 0 % real return (inflation equal to the return), the
// spreadsheet closed forms written out (FV for the saving phase, PV with type 1 for the income),
// and month-by-month runs for how long the money lasts.

const base: RetirementInput = {
  currentAge: 35,
  retirementAge: 65,
  planUntilAge: 95,
  currentSavings: 50_000,
  monthlyContribution: 500,
  returnBefore: 0,
  returnAfter: 0,
  inflation: 0,
  desiredIncome: 3_000,
  otherIncome: 1_000,
  currency: "USD",
};

const run = (changes: Partial<RetirementInput>) => calculateRetirement({ ...base, ...changes });

describe("calculateRetirement at a 0 % real return", () => {
  it("adds up the savings, the income needed, the gap and the age the money runs out", () => {
    const result = run({});
    // 50,000 + 500 × 360 months
    expect(result.savingsAtRetirement).toBe(230_000);
    expect(result.savingsAtRetirementNominal).toBe(230_000);
    expect(result.totalPaidIn).toBe(230_000);
    // (3,000 − 1,000) × 360 months from 65 to 95
    expect(result.monthlyWithdrawal).toBe(2_000);
    expect(result.neededAtRetirement).toBe(720_000);
    expect(result.gap).toBe(490_000);
    expect(result.surplus).toBe(0);
    // 490,000 over 360 months = 1,361.111… rounded up to the cent
    expect(result.extraMonthly).toBe(1_361.12);
    // 230,000 ÷ 2,000 = 115 full months: 9 years 7 months after 65
    expect(result.monthsLasting).toBe(115);
    expect(result.runOutAge).toEqual({ years: 74, months: 7 });
  });

  it("lists every year of saving, then every year of withdrawals until the money runs out", () => {
    const result = run({});
    const saving = result.yearly.slice(0, 30);
    expect(saving[0]).toMatchObject({ age: 36, paidIn: 6_000, withdrawn: 0, balance: 56_000 });
    expect(saving.at(-1)).toMatchObject({ age: 65, balance: 230_000 });
    const drawing = result.yearly.slice(30);
    expect(drawing[0]).toMatchObject({ age: 66, withdrawn: 24_000, growth: 0, balance: 206_000 });
    // The tenth year pays 7 full months and nothing after: the last row ends at 0.
    expect(drawing.at(-1)).toMatchObject({ age: 75, withdrawn: 14_000, balance: 0 });
    expect(drawing).toHaveLength(10);
  });

  it("shows no gap when savings cover the plan, and a surplus", () => {
    const result = run({ currentSavings: 600_000 });
    expect(result.savingsAtRetirement).toBe(780_000);
    expect(result.gap).toBe(0);
    expect(result.surplus).toBe(60_000);
    expect(result.extraMonthly).toBe(0);
    expect(result.monthsLasting).toBe(390);
    expect(result.yearly.at(-1)).toMatchObject({ age: 95, balance: 60_000 });
  });

  it("needs nothing from savings when the other income covers the income wanted", () => {
    const result = run({ otherIncome: 3_500 });
    expect(result.monthlyWithdrawal).toBe(0);
    expect(result.neededAtRetirement).toBe(0);
    expect(result.monthsLasting).toBeNull();
    expect(result.runOutAge).toBeNull();
    expect(result.yearly.at(-1)).toMatchObject({ age: 95, balance: 230_000 });
  });

  it("cannot close a gap with no years left to save", () => {
    const result = run({ currentAge: 65 });
    expect(result.monthsToRetirement).toBe(0);
    expect(result.savingsAtRetirement).toBe(50_000);
    expect(result.gap).toBe(670_000);
    expect(result.extraMonthly).toBeNull();
    expect(result.yearly[0]).toMatchObject({ age: 66, withdrawn: 24_000 });
  });
});

describe("calculateRetirement with returns and inflation", () => {
  const input = { returnBefore: 6, returnAfter: 4, inflation: 2.5 };

  it("grows savings at the real return (1 + r) / (1 + π) − 1, in today's money", () => {
    const result = run(input);
    const i = (1.06 / 1.025) ** (1 / 12) - 1;
    const growth = (1 + i) ** 360;
    expect(result.savingsAtRetirement).toBeCloseTo(50_000 * growth + (500 * (growth - 1)) / i, 4);
    // In the money of that year: grown by 30 years of inflation.
    expect(result.savingsAtRetirementNominal).toBeCloseTo(
      result.savingsAtRetirement * 1.025 ** 30,
      4,
    );
  });

  it("needs the present value of the income, paid at the start of each month", () => {
    const result = run(input);
    const j = (1.04 / 1.025) ** (1 / 12) - 1;
    const needed = 2_000 * ((1 - (1 + j) ** -360) / j) * (1 + j);
    expect(result.neededAtRetirement).toBeCloseTo(needed, 4);
    expect(result.neededAtRetirement).toBeCloseTo(presentValue(2_000, j, 360, "start"), 6);
    expect(result.gap).toBeCloseTo(needed - result.savingsAtRetirement, 4);
  });

  it("closes the gap: the extra each month brings the savings to what is needed", () => {
    const result = run(input);
    const extra = result.extraMonthly ?? 0;
    const closed = run({ ...input, monthlyContribution: 500 + extra });
    expect(closed.gap).toBe(0);
    expect(closed.surplus).toBeLessThan(extra * 2);
    const short = run({ ...input, monthlyContribution: 500 + extra - 0.01 });
    expect(short.gap).toBeGreaterThan(0);
  });

  it("matches a month-by-month run for how long the money lasts", () => {
    const result = run(input);
    const j = (1.04 / 1.025) ** (1 / 12) - 1;
    let balance = result.savingsAtRetirement;
    let months = 0;
    while (balance >= 2_000) {
      balance = (balance - 2_000) * (1 + j);
      months++;
    }
    expect(result.monthsLasting).toBe(months);
    const runOut = 65 * 12 + months;
    expect(result.runOutAge).toEqual({ years: Math.floor(runOut / 12), months: runOut % 12 });
  });

  it("never runs out when the real return pays the income", () => {
    const result = run({ ...input, currentSavings: 2_000_000 });
    expect(result.monthsLasting).toBeNull();
    expect(result.runOutAge).toBeNull();
    expect(result.yearly.at(-1)?.age).toBe(95);
  });

  it("always runs out when inflation is above the return", () => {
    const result = run({
      returnBefore: 0,
      returnAfter: 0,
      inflation: 3,
      currentSavings: 2_000_000,
    });
    expect(result.monthsLasting).not.toBeNull();
    expect(result.savingsAtRetirement).toBeLessThan(2_000_000);
  });

  it("rounds the extra up to the currency's minor unit", () => {
    expect(run({ currency: "JPY" }).extraMonthly).toBe(1_362);
    expect(run({ currency: "KWD" }).extraMonthly).toBe(1_361.112);
    expect(
      run({
        currency: "JPY",
        currentSavings: 0,
        monthlyContribution: 0,
        desiredIncome: 1,
        otherIncome: 0,
      }).extraMonthly,
    ).toBe(1);
  });

  it("rounds a very large extra up, never down (KWD above 1e10)", () => {
    // Code review repro: the exact extra is 11,659,549,637.948948… KWD; trimming to 12 significant
    // digits before rounding up gave .900, below what is needed.
    const input: RetirementInput = {
      ...base,
      currentAge: 15,
      retirementAge: 16,
      planUntilAge: 120,
      currentSavings: 0,
      monthlyContribution: 0,
      returnBefore: 4.408,
      returnAfter: 0.285,
      inflation: 4.839,
      desiredIncome: 5_159_569.289,
      otherIncome: 0,
      currency: "KWD",
    };
    const result = calculateRetirement(input);
    const exact = requiredContribution(
      { initial: 0, monthlyRate: realMonthlyRate(4.408, 4.839), timing: "end" },
      result.gap,
      12,
    );
    expect(result.extraMonthly).toBe(11_659_549_637.949);
    expect(result.extraMonthly).toBeGreaterThanOrEqual(exact);
  });
});

describe("validateRetirement", () => {
  it("accepts the defaults and reports ages out of order on the later age", () => {
    expect(validateRetirement(base)).toEqual([]);
    expect(validateRetirement({ ...base, retirementAge: 30 })).toEqual([
      { key: "retirementAge", code: "order" },
    ]);
    expect(validateRetirement({ ...base, planUntilAge: 65 })).toEqual([
      { key: "planUntilAge", code: "order" },
    ]);
    expect(validateRetirement({ ...base, currentAge: 65 })).toEqual([]);
  });

  it("reports bad numbers and an unknown currency, and refuses to calculate", () => {
    expect(
      validateRetirement({
        ...base,
        currentAge: 35.5,
        returnBefore: 101,
        otherIncome: Number.NaN,
        currency: "XXX",
      }),
    ).toEqual([
      { key: "currentAge", code: "decimals" },
      { key: "returnBefore", code: "range" },
      { key: "otherIncome", code: "number" },
      { key: "currency", code: "choice" },
    ]);
    expect(() => run({ planUntilAge: 60 })).toThrow(RangeError);
  });
});
