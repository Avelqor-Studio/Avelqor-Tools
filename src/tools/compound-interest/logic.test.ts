import { describe, expect, it } from "vitest";
import { toFixedMinor } from "../../lib/finance";
import { example } from "./example";
import {
  type Compounding,
  calculate,
  type Input,
  NUMBER_RULES,
  scheduleCsv,
  validate,
} from "./logic";
import tool from "./tool";

// Sources. Expected values come from the acceptance vectors below and from spreadsheet
// formulas: FV(rate, nper, pmt, pv, type) in Excel, Google Sheets and LibreOffice Calc. Every
// formula is written next to its value, so it can be pasted into a sheet to check.

const base: Input = {
  initialDeposit: 10_000,
  monthlyContribution: 0,
  annualRate: 5,
  compounding: "monthly",
  years: 10,
  months: 0,
  timing: "end",
  contributionIncrease: 0,
};

const run = (changes: Partial<Input>) => calculate({ ...base, ...changes });
const cents = (value: number) => toFixedMinor(value, 2);

/** The closed form behind spreadsheet FV, used where a test compares to it numerically. */
function fv(rate: number, nper: number, pmt: number, pv: number, type: 0 | 1 = 0): number {
  if (rate === 0) return -(pv + pmt * nper);
  const growth = (1 + rate) ** nper;
  return -(pv * growth + (pmt * (1 + rate * type) * (growth - 1)) / rate);
}

/** The equivalent monthly rate, written the way it is typed into a sheet. */
const equivalent = (r: number, n: number) => (1 + r / n) ** (n / 12) - 1;

describe("calculate: acceptance vectors", () => {
  it("10,000 at 5 % compounded annually for 10 years", () => {
    // Lump sum, annual compounding; =FV(0.05,10,0,-10000)
    expect(cents(run({ compounding: "annually" }).finalBalance)).toBe("16288.95");
  });

  it("10,000 at 5 % compounded monthly for 10 years", () => {
    // Lump sum, monthly compounding; =FV(0.05/12,120,0,-10000)
    expect(cents(run({}).finalBalance)).toBe("16470.09");
  });

  it("100/month at end of month, 5 % monthly, 10 years", () => {
    // Contributions only; =FV(0.05/12,120,-100,0)
    expect(cents(run({ initialDeposit: 0, monthlyContribution: 100 }).finalBalance)).toBe(
      "15528.23",
    );
    // The default case; =FV(0.05/12,120,-100,-10000)
    expect(cents(run({ monthlyContribution: 100 }).finalBalance)).toBe("31998.32");
  });

  it("beginning of month equals end of month × (1 + monthly rate)", () => {
    const end = run({ initialDeposit: 0, monthlyContribution: 100 });
    const start = run({ initialDeposit: 0, monthlyContribution: 100, timing: "start" });
    expect(start.finalBalance).toBeCloseTo(end.finalBalance * (1 + end.monthlyRate), 6);
    // Contributions at the start of the month; =FV(0.05/12,120,-100,0,1)
    expect(cents(start.finalBalance)).toBe("15592.93");
  });

  it("0 % gives exactly the contributions, without division by zero", () => {
    const result = run({ annualRate: 0, monthlyContribution: 100, contributionIncrease: 10 });
    expect(result.monthlyRate).toBe(0);
    expect(result.finalBalance).toBe(result.totalContributions);
    expect(result.totalInterest).toBe(0);
    expect(result.monthly.every((row) => row.interest === 0)).toBe(true);
  });

  it("daily (365) compounding with the equivalent monthly rate", () => {
    // Daily compounding, monthly contributions; =FV((1+0.05/365)^(365/12)-1,120,-100,-10000)
    expect(cents(run({ compounding: "daily", monthlyContribution: 100 }).finalBalance)).toBe(
      "32023.26",
    );
  });

  it("quarterly compounding with the equivalent monthly rate", () => {
    // Quarterly compounding, monthly contributions; =FV((1+0.05/4)^(4/12)-1,120,-100,-10000)
    expect(cents(run({ compounding: "quarterly", monthlyContribution: 100 }).finalBalance)).toBe(
      "31947.25",
    );
  });
});

describe("calculate: equivalent monthly rate", () => {
  // Lump sums for whole years must match the textbook formula P(1 + r/n)^(n·t), which doesn't
  // use the equivalent rate, so these check the method independently.
  it.each([
    ["annually", "16288.95"], // =10000*(1+0.05)^10
    ["semiannually", "16386.16"], // =10000*(1+0.05/2)^20
    ["quarterly", "16436.19"], // =10000*(1+0.05/4)^40
    ["monthly", "16470.09"], // =10000*(1+0.05/12)^120
    ["daily", "16486.65"], // =10000*(1+0.05/365)^3650
  ] as const)("10,000 at 5 %% compounded %s for 10 years", (compounding, expected) => {
    expect(cents(run({ compounding }).finalBalance)).toBe(expected);
  });

  it("is (1 + r/n)^(n/12) − 1 for every compounding", () => {
    const cases: readonly [Compounding, number][] = [
      ["annually", 1],
      ["semiannually", 2],
      ["quarterly", 4],
      ["monthly", 12],
      ["daily", 365],
    ];
    for (const [compounding, n] of cases) {
      expect(run({ compounding, annualRate: 7.125 }).monthlyRate).toBeCloseTo(
        equivalent(0.07125, n),
        15,
      );
    }
  });

  it("annual compounding with contributions", () => {
    // =FV((1+0.05)^(1/12)-1,120,-100,-10000)
    expect(cents(run({ compounding: "annually", monthlyContribution: 100 }).finalBalance)).toBe(
      "31725.26",
    );
  });
});

describe("calculate: duration, timing and increase", () => {
  it("adds the extra months to the years", () => {
    const result = run({ monthlyContribution: 100, months: 6 });
    expect(result.months).toBe(126);
    // =FV(0.05/12,126,-100,-10000)
    expect(cents(result.finalBalance)).toBe("33412.95");
    // =FV(0.05/12,126,-100,-10000,1)
    expect(cents(run({ monthlyContribution: 100, months: 6, timing: "start" }).finalBalance)).toBe(
      "33481.81",
    );
  });

  it("0 extra months gives exactly whole years", () => {
    expect(run({ years: 1, months: 0 }).months).toBe(12);
  });

  it("raises the contribution once a year, from month 13", () => {
    // Hand calculation: 12 × 100 + 12 × 110 = 2,520.
    const flat = run({
      initialDeposit: 0,
      monthlyContribution: 100,
      annualRate: 0,
      years: 2,
      contributionIncrease: 10,
    });
    expect(flat.finalBalance).toBeCloseTo(2520, 9);
    expect(flat.monthly[11]?.contributions).toBe(100);
    expect(flat.monthly[12]?.contributions).toBeCloseTo(110, 12);

    // Year 1 grows on through year 2: =FV(0.05/12,12,-110,-FV(0.05/12,12,-100,0))
    const grown = run({
      initialDeposit: 0,
      monthlyContribution: 100,
      years: 2,
      contributionIncrease: 10,
    });
    expect(cents(grown.finalBalance)).toBe("2641.38");
  });

  it("with 0 contribution and 0 deposit stays at 0", () => {
    const result = run({ initialDeposit: 0 });
    expect(result.finalBalance).toBe(0);
    expect(result.totalInterest).toBe(0);
  });
});

describe("calculate: schedule", () => {
  const result = run({ monthlyContribution: 100, months: 6, contributionIncrease: 3 });

  it("has one monthly row per month and a yearly row for the final part-year", () => {
    expect(result.monthly).toHaveLength(126);
    expect(result.yearly).toHaveLength(11);
    expect(result.yearly.map((row) => row.months)).toEqual([...Array(10).fill(12), 6]);
    expect(result.yearly.at(-1)?.period).toBe(11);
  });

  it("counts the initial deposit in period 1", () => {
    expect(result.monthly[0]?.contributions).toBe(10_100);
    expect(result.yearly[0]?.contributions).toBe(10_000 + 12 * 100);
  });

  it("keeps rows, cumulative values and totals consistent", () => {
    for (const rows of [result.monthly, result.yearly]) {
      const sum = (pick: (row: (typeof rows)[number]) => number) =>
        rows.reduce((total, row) => total + pick(row), 0);
      expect(sum((row) => row.contributions)).toBeCloseTo(result.totalContributions, 6);
      expect(sum((row) => row.interest)).toBeCloseTo(result.totalInterest, 6);
      for (const row of rows) {
        expect(row.endBalance).toBeCloseTo(row.cumulativeContributions + row.cumulativeInterest, 6);
      }
      expect(rows.at(-1)?.endBalance).toBe(result.finalBalance);
    }
    result.yearly.slice(0, 10).forEach((row, index) => {
      expect(row.endBalance).toBe(result.monthly[index * 12 + 11]?.endBalance);
    });
  });
});

describe("calculate: precision and determinism", () => {
  it("matches the closed form over 100 years 11 months without drift", () => {
    const input = { initialDeposit: 12_345.67, monthlyContribution: 250.5, annualRate: 7.25 };
    const result = run({ ...input, years: 100, months: 11 });
    // =FV(0.0725/12,1211,-250.5,-12345.67)
    const expected = fv(0.0725 / 12, 1211, -250.5, -12_345.67);
    expect(Math.abs(result.finalBalance / expected - 1)).toBeLessThan(1e-12);
  });

  it("keeps 0 % sums exact over 1,211 months of 0.1", () => {
    const result = run({
      initialDeposit: 0,
      monthlyContribution: 0.1,
      annualRate: 0,
      years: 100,
      months: 11,
    });
    expect(result.finalBalance).toBe(result.totalContributions);
    expect(cents(result.finalBalance)).toBe("121.10");
  });

  it("stays finite at the largest inputs", () => {
    const result = calculate({
      initialDeposit: NUMBER_RULES.initialDeposit.max,
      monthlyContribution: NUMBER_RULES.monthlyContribution.max,
      annualRate: NUMBER_RULES.annualRate.max,
      compounding: "daily",
      years: NUMBER_RULES.years.max,
      months: NUMBER_RULES.months.max,
      timing: "start",
      contributionIncrease: NUMBER_RULES.contributionIncrease.max,
    });
    expect(Number.isFinite(result.finalBalance)).toBe(true);
    expect(toFixedMinor(result.finalBalance, 2)).toMatch(/^\d+\.\d{2}$/);
  });

  it("returns equal results for equal inputs", () => {
    expect(run({ monthlyContribution: 100 })).toEqual(run({ monthlyContribution: 100 }));
  });
});

describe("validate", () => {
  it("accepts the documented bounds", () => {
    expect(validate({ ...base, initialDeposit: 0, years: 1, months: 11, annualRate: 100 })).toEqual(
      [],
    );
    expect(
      validate({ ...base, initialDeposit: 1e9, monthlyContribution: 1e7, years: 100 }),
    ).toEqual([]);
    expect(validate({ ...base, annualRate: 5.125, contributionIncrease: 2.5 })).toEqual([]);
  });

  it.each([
    ["initialDeposit", -0.01, "range"],
    ["initialDeposit", 1_000_000_000.01, "range"],
    ["monthlyContribution", 10_000_001, "range"],
    ["monthlyContribution", Number.NaN, "number"],
    ["annualRate", 100.001, "range"],
    ["annualRate", 5.1234, "decimals"],
    ["annualRate", Number.POSITIVE_INFINITY, "number"],
    ["years", 0, "range"],
    ["years", 101, "range"],
    ["years", 1.5, "decimals"],
    ["months", 12, "range"],
    ["months", 0.5, "decimals"],
    ["contributionIncrease", 100.5, "range"],
    ["contributionIncrease", 1.0001, "decimals"],
  ] as const)("rejects %s = %s (%s)", (key, value, code) => {
    expect(validate({ ...base, [key]: value })).toEqual([{ key, code }]);
  });

  it("rejects unknown choices", () => {
    const input = { ...base, compounding: "weekly", timing: "middle" } as unknown as Input;
    expect(validate(input)).toEqual([
      { key: "compounding", code: "choice" },
      { key: "timing", code: "choice" },
    ]);
  });

  it("rejects a length of 0 years and 0 months", () => {
    expect(validate({ ...base, years: 0, months: 0 })).toEqual([{ key: "years", code: "range" }]);
  });

  it("makes calculate throw, naming every invalid key", () => {
    expect(() => run({ years: 0, annualRate: 1.2345 })).toThrow(RangeError);
    expect(() => run({ years: 0, annualRate: 1.2345 })).toThrow(/"annualRate".*"years"/);
  });
});

describe("example", () => {
  const inputs = Object.freeze({
    initialDeposit: 10_000,
    monthlyContribution: 100,
    annualRate: 5,
    compounding: "monthly",
    years: 10,
    timing: "end",
  });

  it("computes equal results when called twice with the same frozen inputs", () => {
    const first = example.compute(inputs);
    expect(example.compute(inputs)).toEqual(first);
    // The default case; =FV(0.05/12,120,-100,-10000)
    expect(cents((first as { finalBalance: number }).finalBalance)).toBe("31998.32");
  });

  it("compares the same inputs under other options for the page copy", () => {
    // result.compare feeds the "Compounding frequency" table, the FAQ and "More examples" of
    // src/content/tools/compound-interest/en.md, so no number in that copy is typed by hand. Each
    // value is checked against a spreadsheet formula, not against calculate().
    const compare = (
      example.compute(inputs) as {
        compare: Record<
          string,
          { finalBalance: number; totalContributions: number; totalInterest: number }
        >;
      }
    ).compare;
    // Lump sum, annual compounding; =FV(0.05,10,0,-10000)
    expect(cents(compare["lumpSum"]?.finalBalance ?? Number.NaN)).toBe("16288.95");
    expect(cents(compare["lumpSum"]?.totalContributions ?? Number.NaN)).toBe("10000.00");
    expect(cents(compare["lumpSum"]?.totalInterest ?? Number.NaN)).toBe("6288.95");
    // =FV((1+0.05)^(1/12)-1,120,-100,-10000)
    expect(compare["annually"]?.finalBalance).toBeCloseTo(
      fv(equivalent(0.05, 1), 120, -100, -10_000),
      6,
    );
    // =FV((1+0.05/4)^(4/12)-1,120,-100,-10000)
    expect(compare["quarterly"]?.finalBalance).toBeCloseTo(
      fv(equivalent(0.05, 4), 120, -100, -10_000),
      6,
    );
    // =FV((1+0.05/365)^(365/12)-1,120,-100,-10000)
    expect(compare["daily"]?.finalBalance).toBeCloseTo(
      fv(equivalent(0.05, 365), 120, -100, -10_000),
      6,
    );
    // Start of month: =FV(0.05/12,120,-100,-10000,1)
    expect(compare["startOfMonth"]?.finalBalance).toBeCloseTo(
      fv(0.05 / 12, 120, -100, -10_000, 1),
      6,
    );
    expect(cents(compare["startOfMonth"]?.totalContributions ?? Number.NaN)).toBe("22000.00");
    // More frequent compounding never lowers the balance.
    const order = ["annually", "quarterly", "daily"].map((k) => compare[k]?.finalBalance ?? 0);
    expect(order).toEqual(order.toSorted((x, y) => x - y));
  });

  it("defaults the optional months and contribution increase to 0", () => {
    expect(example.compute(inputs)).toEqual(
      example.compute({ ...inputs, months: 0, contributionIncrease: 0 }),
    );
  });

  it.each([
    "initialDeposit",
    "monthlyContribution",
    "annualRate",
    "compounding",
    "years",
    "timing",
  ])("throws naming %s when it is missing", (key) => {
    const { [key as keyof typeof inputs]: _, ...rest } = inputs;
    expect(() => example.compute(rest)).toThrow(`"${key}"`);
  });

  it("throws naming a key of the wrong type", () => {
    expect(() => example.compute({ ...inputs, years: "10" })).toThrow(
      'example input "years" must be a number',
    );
    expect(() => example.compute({ ...inputs, compounding: "weekly" })).toThrow(
      'example input "compounding" must be one of',
    );
    expect(() => example.compute({ ...inputs, months: [1] })).toThrow('"months"');
  });

  it("throws naming an unknown key", () => {
    expect(() => example.compute({ ...inputs, rate: 5 })).toThrow('"rate"');
  });

  it("takes an optional currency of the calculator's, as each locale's page sets it", () => {
    // English has none (USD); the Arabic page writes SAR. The figures do not depend on it.
    const { finalBalance } = example.compute(inputs) as { finalBalance: number };
    for (const currency of ["USD", "SAR", "EGP", "AED"])
      expect(example.compute({ ...inputs, currency })).toMatchObject({ finalBalance });
    expect(() => example.compute({ ...inputs, currency: "XYZ" })).toThrow('"currency"');
    expect(() => example.compute({ ...inputs, currency: "KWD" })).toThrow('"currency"');
  });

  it("names its choices' UI strings for other locales on the server only", () => {
    // tool.ts carries them; example.ts, which the island imports for its formats, does not.
    expect(tool.example.choices).toEqual({
      "example.compounding": "ci.compounding",
      "example.timing": "ci.timing",
    });
    expect(example.choices).toBeUndefined();
    expect(tool.example.compute).toBe(example.compute);
  });

  it("throws naming an input out of range", () => {
    expect(() => example.compute({ ...inputs, years: 101 })).toThrow('"years"');
  });

  it("formats rates in percent units: 5 is 5 %, not 500 %", () => {
    const format = (path: string, value: number) =>
      new Intl.NumberFormat("en", example.formats?.[path]).format(value);
    expect(format("example.annualRate", 5)).toBe("5%");
    expect(format("example.annualRate", 5.125)).toBe("5.125%");
    expect(format("example.contributionIncrease", 2.5)).toBe("2.5%");
    expect(format("result.finalBalance", 31_998.322921469524)).toBe("$31,998.32");
  });
});

describe("scheduleCsv", () => {
  const headers = {
    period: "Year",
    contributions: "Contributions",
    interest: "Interest",
    cumulativeContributions: "Total contributions",
    cumulativeInterest: "Total interest",
    endBalance: 'End balance, "USD"',
  };

  it("writes a header row and rounded rows with CRLF line ends", () => {
    // Hand calculation at 0 %: year 1 = 1,000 + 12 × 100.5, year 2 = 12 × 100.5.
    const { yearly } = run({
      initialDeposit: 1000,
      monthlyContribution: 100.5,
      annualRate: 0,
      years: 2,
    });
    expect(scheduleCsv(yearly, headers, 2)).toBe(
      'Year,Contributions,Interest,Total contributions,Total interest,"End balance, ""USD"""\r\n' +
        "1,2206.00,0.00,2206.00,0.00,2206.00\r\n" +
        "2,1206.00,0.00,3412.00,0.00,3412.00\r\n",
    );
  });

  it("uses '.' decimals, no symbols and the given minor unit", () => {
    const { monthly } = run({ monthlyContribution: 100 });
    const lines = scheduleCsv(monthly, headers, 0).trimEnd().split("\r\n");
    expect(lines).toHaveLength(121);
    expect(lines.slice(1).every((line) => /^\d+(,\d+){5}$/.test(line))).toBe(true);
    expect(lines.at(-1)?.split(",").at(-1)).toBe("31998");
  });
});
