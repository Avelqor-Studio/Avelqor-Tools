import { describe, expect, it } from "vitest";
import { toFixedMinor } from "../../lib/finance";
import { calculate } from "../../lib/finance/compound";
import { calculateInvestment } from "../../lib/finance/investment";
import { codec as investmentCodec } from "../investment-calculator/state";
import { codec, investmentParams } from "./state";

// The next-step card from compound interest to the investment calculator: the values
// carry over under the investment page's fragment keys, and the rate becomes the effective
// annual return it amounts to, so the investment page shows the same growth, to the cent.

const cents = (value: number) => toFixedMinor(value, 2);

/** The investment page's result for a handoff link, decoded as the page decodes it. */
function landed(state: Readonly<Record<string, unknown>>) {
  const hash = `#v=1&${new URLSearchParams(investmentParams(state)).toString()}`;
  const decoded = investmentCodec.decode(hash);
  const s = decoded.state;
  return {
    issues: decoded.issues,
    result: calculateInvestment({
      initialAmount: s.initialAmount,
      monthlyContribution: s.monthlyContribution,
      annualReturn: s.annualReturn,
      years: s.years,
      months: s.months,
      timing: s.timing,
      contributionIncrease: s.contributionIncrease,
      annualFee: 0,
      inflation: 0,
    }),
  };
}

describe("investmentParams", () => {
  it("maps the defaults, the rate as its effective annual return to 6 decimals", () => {
    // 5 % compounded monthly is (1 + 0.05/12)^12 − 1 = 5.116190 % a year.
    expect(investmentParams(codec.defaults)).toEqual({
      d: "10000",
      m: "100",
      r: "5.11619",
      y: "10",
      n: "0",
      t: "end",
      g: "0",
      c: "auto",
    });
  });

  it("lands on the same final balance to the cent", () => {
    const cases: (typeof codec.defaults)[] = [
      codec.defaults,
      { ...codec.defaults, compounding: "daily", annualRate: 7.25, timing: "start" },
      { ...codec.defaults, compounding: "quarterly", contributionIncrease: 3, months: 7 },
      { ...codec.defaults, compounding: "semiannually", annualRate: 12.345, years: 12 },
    ];
    for (const state of cases) {
      const { issues, result } = landed(state);
      expect(issues).toEqual([]);
      expect(cents(result.finalBalance)).toBe(cents(calculate(state).finalBalance));
    }
    // The defaults: 31,998.32, the default case.
    expect(cents(landed(codec.defaults).result.finalBalance)).toBe("31998.32");
  });

  it("stays within the 6-decimal rate's precision on large, long runs", () => {
    // The rate is rounded to 0.000001 of a percent, a relative error of up to about 5e-9 a year:
    // over 40 years on 2.4 million that is about 0.34 here, so cents can differ on long, large runs.
    const state: typeof codec.defaults = {
      ...codec.defaults,
      compounding: "semiannually",
      annualRate: 12.345,
      years: 40,
    };
    const exact = calculate(state).finalBalance;
    const shown = landed(state).result.finalBalance;
    expect(Math.abs(shown - exact)).toBeLessThan(exact * 40 * 1e-8);
  });

  it("keeps an annual rate as it is and leaves out a rate above the page's 100 %", () => {
    expect(investmentParams({ annualRate: 4.5, compounding: "annually" })["r"]).toBe("4.5");
    // (1 + r/12)^12 passes 2 at r ≈ 71.4 %; e^r-like daily compounding at r ≈ 69.3 %.
    expect(investmentParams({ annualRate: 71, compounding: "monthly" })).toHaveProperty("r");
    expect(investmentParams({ annualRate: 72, compounding: "monthly" })).not.toHaveProperty("r");
    expect(investmentParams({ annualRate: 69, compounding: "daily" })).toHaveProperty("r");
    expect(investmentParams({ annualRate: 70, compounding: "daily" })).not.toHaveProperty("r");
    expect(investmentParams({ annualRate: 100, compounding: "daily" })).not.toHaveProperty("r");
  });

  it("gives a fragment the investment page decodes without issues", () => {
    const params = investmentParams({ ...codec.defaults, currency: "GBP", annualRate: 6.25 });
    const hash = `#v=1&${new URLSearchParams(params).toString()}`;
    const { state, issues } = investmentCodec.decode(hash);
    expect(issues).toEqual([]);
    expect(state).toMatchObject({
      initialAmount: 10_000,
      monthlyContribution: 100,
      currency: "GBP",
    });
  });
});
