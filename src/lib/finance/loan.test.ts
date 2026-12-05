import { describe, expect, it } from "vitest";
import { minorDigits, toMinor } from "./currency";
import {
  calculateLoan,
  type Frequency,
  isLoanDate,
  type LoanInput,
  onePeriodAfter,
  PERIODS_PER_YEAR,
  smallestLoanMinor,
  validate,
} from "./loan";

// Sources. Expected values were worked out outside the engine, with decimal arithmetic
// that follows the method in loan.ts: level payment P·r/(1−(1+r)^−n) rounded up to the minor
// unit; interest = balance × r rounded half up; the last payment clears the balance. The
// month-1 figures can also be checked by hand: interest = principal × r.

const base: LoanInput = {
  principal: 10_000,
  annualRate: 6,
  termMonths: 12,
  frequency: "monthly",
  currency: "USD",
  extraPayment: 0,
  firstPaymentDate: "2027-01-15",
};

/** Principal + interest = sum of payments, and the balance walks to exactly 0, in minor units. */
function expectExact(input: LoanInput): void {
  const result = calculateLoan(input);
  const { currency } = input;
  const minor = (value: number) => toMinor(value, currency);
  const paid = result.schedule.reduce((total, row) => total + minor(row.payment), 0);
  const interest = result.schedule.reduce((total, row) => total + minor(row.interest), 0);
  const principal = minor(input.principal);
  expect(paid).toBe(principal + interest);
  expect(minor(result.totalInterest)).toBe(interest);
  expect(minor(result.totalPaid)).toBe(principal + interest);
  let balance = principal;
  for (const row of result.schedule) {
    expect(minor(row.principal)).toBe(minor(row.payment) - minor(row.interest));
    balance -= minor(row.principal);
    expect(balance).toBe(minor(row.balance));
  }
  expect(balance).toBe(0);
  expect(result.finalPayment).toBe(result.schedule.at(-1)?.payment);
  expect(result.schedule).toHaveLength(result.periods);
}

describe("USD (2 digits): 10,000 at 6 % over 12 months", () => {
  const result = calculateLoan(base);

  it("pays 860.67 a month: 860.664… rounded up", () => {
    // 10000 × 0.005 / (1 − 1.005^−12) = 860.664…
    expect(result.payment).toBe(860.67);
    expect(result.periods).toBe(12);
  });

  it("starts with interest of balance × r", () => {
    // Month 1: 10000 × 0.005 = 50.00. Month 2: 9189.33 × 0.005 = 45.94665 → 45.95.
    const [first, second, third] = result.schedule;
    expect(first).toEqual({
      period: 1,
      date: "2027-01-15",
      payment: 860.67,
      interest: 50,
      principal: 810.67,
      extra: 0,
      balance: 9189.33,
    });
    expect([second?.interest, second?.principal, second?.balance]).toEqual([
      45.95, 814.72, 8374.61,
    ]);
    expect([third?.interest, third?.balance]).toEqual([41.87, 7555.81]);
  });

  it("lets the last payment absorb the remainder, never above the others", () => {
    expect(result.finalPayment).toBe(860.59);
    expect(result.schedule.at(-1)?.interest).toBe(4.28);
    expect(result.totalInterest).toBe(327.96);
    expect(result.totalPaid).toBe(10_327.96);
    expect(result.payoffDate).toBe("2027-12-15");
  });

  it("sums to principal plus interest", () => expectExact(base));
});

describe("JPY (0 digits): 1,000,000 at 3.6 % over 12 months", () => {
  const input: LoanInput = { ...base, principal: 1_000_000, annualRate: 3.6, currency: "JPY" };
  const result = calculateLoan(input);

  it("keeps every amount a whole yen", () => {
    // r = 0.003. Month 1: 1,000,000 × 0.003 = 3000. Month 2: 918,032 × 0.003 = 2754.096 → 2754.
    expect(result.payment).toBe(84_968);
    expect(result.schedule.slice(0, 3).map((row) => [row.interest, row.balance])).toEqual([
      [3000, 918_032],
      [2754, 835_818],
      [2507, 753_357],
    ]);
    for (const row of result.schedule) expect(Number.isInteger(row.payment)).toBe(true);
    expect(result.finalPayment).toBe(84_957);
    expect(result.totalInterest).toBe(19_605);
  });

  it("sums to principal plus interest", () => expectExact(input));

  it("rejects an amount that rounds to 0 yen instead of throwing", () => {
    // 0.4 passes the 0.01 rule but is 0 yen after rounding: nothing to amortize.
    const tiny: LoanInput = { ...input, principal: 0.4 };
    expect(validate(tiny)).toEqual([{ key: "principal", code: "range" }]);
    expect(() => calculateLoan(tiny)).toThrow(RangeError);
    expect(() => calculateLoan(tiny)).toThrow(/"principal" must be a number from 0.01/);
    // 0.5 rounds half up to 1 yen, the smallest loan in JPY.
    expect(calculateLoan({ ...input, principal: 0.5, termMonths: 1 }).totalPaid).toBe(1);
  });
});

describe("smallestLoanMinor", () => {
  it("is the 0.01 minimum in minor units, and at least 1", () => {
    expect(smallestLoanMinor("USD")).toBe(1);
    expect(smallestLoanMinor("KWD")).toBe(10);
    expect(smallestLoanMinor("JPY")).toBe(1);
    expect(smallestLoanMinor("CLP")).toBe(1);
  });
});

describe("KWD (3 digits): 5,000 at 5 % over 6 months", () => {
  const input: LoanInput = {
    ...base,
    principal: 5000,
    annualRate: 5,
    termMonths: 6,
    currency: "KWD",
  };
  const result = calculateLoan(input);

  it("works to the fils", () => {
    // r = 0.05/12. Month 1: 5000 × r = 20.8333… → 20.833.
    expect(minorDigits("KWD")).toBe(3);
    expect(result.payment).toBe(845.529);
    expect(result.schedule[0]?.interest).toBe(20.833);
    expect(result.schedule[0]?.balance).toBe(4175.304);
    expect(result.schedule[1]?.interest).toBe(17.397);
    expect(result.finalPayment).toBe(845.524);
    expect(result.totalInterest).toBe(73.169);
    expect(result.totalPaid).toBe(5073.169);
  });

  it("sums to principal plus interest", () => expectExact(input));
});

describe("zero rate", () => {
  it("splits the principal evenly, rounded up, and the last payment takes what is left (USD)", () => {
    // 100.00 / 3 = 33.33… → 33.34.
    const input: LoanInput = { ...base, principal: 100, annualRate: 0, termMonths: 3 };
    const result = calculateLoan(input);
    expect(result.schedule.map((row) => row.payment)).toEqual([33.34, 33.34, 33.32]);
    expect(result.totalInterest).toBe(0);
    expect(result.totalPaid).toBe(100);
    expectExact(input);
  });

  it("works for JPY", () => {
    const input: LoanInput = {
      ...base,
      principal: 1000,
      annualRate: 0,
      termMonths: 3,
      currency: "JPY",
    };
    expect(calculateLoan(input).schedule.map((row) => row.payment)).toEqual([334, 334, 332]);
    expectExact(input);
  });
});

describe("extra payment", () => {
  const input: LoanInput = { ...base, extraPayment: 100 };
  const result = calculateLoan(input);

  it("shortens the term and reports the interest saved", () => {
    // 860.67 + 100 = 960.67 a month: month 1 clears 910.67, balance 9089.33.
    expect(result.payment).toBe(860.67);
    expect(result.schedule[0]).toMatchObject({ payment: 960.67, extra: 100, balance: 9089.33 });
    expect(result.scheduledPeriods).toBe(12);
    expect(result.periods).toBe(11);
    expect(result.periodsSaved).toBe(1);
    expect(result.finalPayment).toBe(689.07);
    expect(result.totalInterest).toBe(295.77);
    // 327.96 without extra − 295.77 with it.
    expect(result.interestSaved).toBe(32.19);
    expect(result.payoffDate).toBe("2027-11-15");
  });

  it("sums to principal plus interest", () => expectExact(input));

  it("reports no saving without extra", () => {
    const plain = calculateLoan(base);
    expect(plain.interestSaved).toBe(0);
    expect(plain.periodsSaved).toBe(0);
    expect(plain.scheduledPeriods).toBe(plain.periods);
  });

  it("clears a small loan in one payment when the extra covers it", () => {
    const small = calculateLoan({ ...base, principal: 500, extraPayment: 10_000 });
    expect(small.periods).toBe(1);
    expect(small.schedule[0]?.balance).toBe(0);
  });
});

describe("payment frequency", () => {
  const cases: [Frequency, number][] = [
    ["monthly", 12],
    ["biweekly", 26],
    ["weekly", 52],
  ];

  it.each(cases)(
    "%s runs %i payments a year at a nominal rate per period",
    (frequency, perYear) => {
      expect(PERIODS_PER_YEAR[frequency]).toBe(perYear);
      const input: LoanInput = { ...base, frequency, termMonths: 24 };
      const result = calculateLoan(input);
      expect(result.periods).toBe(2 * perYear);
      // Period 1 interest = principal × (6 % / periods per year), in cents.
      expect(result.schedule[0]?.interest).toBe(Math.round((10_000 * 0.06 * 100) / perYear) / 100);
      expectExact(input);
    },
  );

  it("dates biweekly and weekly payments 14 and 7 days apart", () => {
    const dates = (frequency: Frequency) =>
      calculateLoan({ ...base, frequency, termMonths: 12 })
        .schedule.slice(0, 3)
        .map((row) => row.date);
    expect(dates("biweekly")).toEqual(["2027-01-15", "2027-01-29", "2027-02-12"]);
    expect(dates("weekly")).toEqual(["2027-01-15", "2027-01-22", "2027-01-29"]);
  });

  it("keeps the first payment's day of month, clamped to short months", () => {
    const result = calculateLoan({ ...base, firstPaymentDate: "2027-01-31", termMonths: 14 });
    expect(result.schedule.slice(0, 4).map((row) => row.date)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
    expect(result.payoffDate).toBe("2028-02-29");
  });
});

describe("exactness across currencies, rates and terms", () => {
  it("balances to the minor unit in every combination", () => {
    for (const currency of ["USD", "JPY", "KWD", "BHD"]) {
      for (const annualRate of [0, 0.125, 7.9, 100]) {
        for (const termMonths of [1, 7, 60, 360]) {
          for (const frequency of ["monthly", "biweekly", "weekly"] as const) {
            for (const extraPayment of [0, 37.5]) {
              expectExact({
                principal: 123_456.789,
                annualRate,
                termMonths,
                frequency,
                currency,
                extraPayment,
                firstPaymentDate: "2027-03-31",
              });
            }
          }
        }
      }
    }
  }, 30_000);
});

describe("the last payment is never larger than the regular one", () => {
  // The level payment is rounded up to the minor unit, so rounding never leaves a larger last
  // payment, at the limits of every input too (rate 0–100, term 1–1200 months) and in currencies
  // with 0, 2 and 3 decimals. The schedule can end a period early instead.
  it("bounds the last payment by 0 < last ≤ regular across the input grid", () => {
    for (const currency of ["JPY", "USD", "KWD"]) {
      for (const annualRate of [0, 0.001, 0.125, 1, 6, 7.9, 24, 30, 50, 99.999, 100]) {
        for (const termMonths of [1, 2, 7, 12, 60, 359, 360, 480, 1199, 1200]) {
          for (const principal of [0.5, 1, 99.99, 123_456.789, 300_000, 10_000_000_000]) {
            for (const frequency of ["monthly", "biweekly", "weekly"] as const) {
              const input: LoanInput = {
                ...base,
                principal,
                annualRate,
                termMonths,
                frequency,
                currency,
              };
              const result = calculateLoan(input);
              const label = JSON.stringify({
                currency,
                annualRate,
                termMonths,
                principal,
                frequency,
              });
              expect(result.finalPayment, label).toBeGreaterThan(0);
              expect(result.finalPayment, label).toBeLessThanOrEqual(result.payment);
              expect(result.schedule.at(-1)?.balance, label).toBe(0);
            }
          }
        }
      }
    }
  }, 60_000);

  it("repays principal at the rate and term limits instead of a balloon", () => {
    // 300,000 at 100 % over 1200 months: the payment is just above the 25,000.00 of interest.
    const result = calculateLoan({
      ...base,
      principal: 300_000,
      annualRate: 100,
      termMonths: 1200,
    });
    expect(result.payment).toBe(25_000.01);
    expect(result.finalPayment).toBeLessThanOrEqual(result.payment);
    expectExact({ ...base, principal: 300_000, annualRate: 100, termMonths: 1200 });
  });

  it("ends a 0 % loan early rather than with a larger last payment", () => {
    // 10.00 over 7 months: 1.43 a month clears it in 7 with 1.42 last.
    // 0.10 over 7 months: 0.02 a month clears it in 5.
    const small = calculateLoan({ ...base, principal: 0.1, annualRate: 0, termMonths: 7 });
    expect(small.payment).toBe(0.02);
    expect(small.periods).toBe(5);
    expect(small.finalPayment).toBe(0.02);
  });
});

describe("validate and errors", () => {
  it("accepts the base input", () => expect(validate(base)).toEqual([]));

  it("names every invalid input in order", () => {
    const issues = validate({
      principal: 0,
      annualRate: 100.0001,
      termMonths: 1.5,
      frequency: "daily" as Frequency,
      currency: "XXX",
      extraPayment: Number.NaN,
      firstPaymentDate: "2027-02-30",
    });
    expect(issues).toEqual([
      { key: "principal", code: "range" },
      { key: "annualRate", code: "range" },
      { key: "termMonths", code: "decimals" },
      { key: "extraPayment", code: "number" },
      { key: "frequency", code: "choice" },
      { key: "currency", code: "choice" },
      { key: "firstPaymentDate", code: "date" },
    ]);
  });

  it("throws a RangeError from calculateLoan", () => {
    expect(() => calculateLoan({ ...base, termMonths: 0 })).toThrow(RangeError);
    expect(() => calculateLoan({ ...base, currency: "usd" })).toThrow(/CURRENCY_CODES/);
  });
});

describe("date helpers", () => {
  it("reports real calendar dates only", () => {
    expect(isLoanDate("2026-02-28")).toBe(true);
    expect(isLoanDate("2026-02-30")).toBe(false);
    expect(isLoanDate("26-02-28")).toBe(false);
    expect(isLoanDate("")).toBe(false);
  });

  it("steps one payment period: a month clamps, two weeks and a week are 14 and 7 days", () => {
    expect(onePeriodAfter("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(onePeriodAfter("2026-12-15", "monthly")).toBe("2027-01-15");
    expect(onePeriodAfter("2026-02-20", "biweekly")).toBe("2026-03-06");
    expect(onePeriodAfter("2026-02-20", "weekly")).toBe("2026-02-27");
    expect(() => onePeriodAfter("2026-02-30", "monthly")).toThrow(RangeError);
  });
});
