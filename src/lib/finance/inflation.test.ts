import { beforeAll, describe, expect, it } from "vitest";
import { cpiValue, loadCpiDataset } from "../../data/cpi";
import { addMonths, type CpiDataset } from "../../data/cpi/schema";
import {
  calculateInflation,
  INFLATION_CURRENCIES,
  type InflationInput,
  periodIssue,
  type SeriesSpan,
  validateInflation,
} from "./inflation";

// Expected values were computed independently with Python's `decimal` (precision 60, ROUND_HALF_UP)
// from the index values stored in src/data/cpi/cpi.json, read with `parse_float=Decimal`:
//   value  = (amount × CPI(to) / CPI(from)).quantize(0.01, ROUND_HALF_UP)
//   change = ((CPI(to) / CPI(from) − 1) × 100).quantize(0.01, ROUND_HALF_UP)
//   annual = (((CPI(to) / CPI(from)) ** (12 / months) − 1) × 100).quantize(0.01, ROUND_HALF_UP)
// The stored values are checked against each agency's files by src/data/cpi/cpi.test.ts; the
// index values each case uses are written out too, so a refresh that revised one fails here first.

let dataset: CpiDataset;
let spans: Record<string, SeriesSpan>;

beforeAll(async () => {
  dataset = await loadCpiDataset();
  spans = Object.fromEntries(
    Object.entries(dataset.currencies).map(([code, series]) => [
      code,
      {
        firstPeriod: series.source.firstPeriod,
        lastPeriod: series.source.lastPeriod,
        gaps: series.gaps.map((gap) => gap.period),
      },
    ]),
  );
});

/** The stored index value of a month, which must exist. */
function stored(currency: string, period: string): number {
  const series = dataset.currencies[currency];
  const value = series ? cpiValue(series, period) : undefined;
  if (typeof value !== "number") throw new Error(`no stored value for ${currency} ${period}`);
  return value;
}

function run(input: InflationInput) {
  expect(validateInflation(input, spans)).toEqual([]);
  return calculateInflation(input, {
    from: stored(input.currency, input.from),
    to: stored(input.currency, input.to),
  });
}

describe("calculateInflation on the stored CPI series", () => {
  it("offers exactly the dataset's currencies", () => {
    expect([...INFLATION_CURRENCIES].sort()).toEqual(Object.keys(dataset.currencies).sort());
  });

  it("USD: 100 from January 2000 to October 2026 (CPI-U 168.8 → 337.511)", () => {
    expect([stored("USD", "2000-01"), stored("USD", "2026-10")]).toEqual([168.8, 337.511]);
    expect(run({ amount: 100, currency: "USD", from: "2000-01", to: "2026-10" })).toEqual({
      amount: 100,
      value: 199.95,
      change: 99.95,
      annual: 2.62,
      months: 321,
    });
  });

  it("EUR: 100 from January 2000 to October 2026 (HICP 58.35 → 104.8)", () => {
    expect([stored("EUR", "2000-01"), stored("EUR", "2026-10")]).toEqual([58.35, 104.8]);
    expect(run({ amount: 100, currency: "EUR", from: "2000-01", to: "2026-10" })).toEqual({
      amount: 100,
      value: 179.61,
      change: 79.61,
      annual: 2.21,
      months: 321,
    });
  });

  it("GBP: 100 from January 2000 to October 2026 (CPI 71.9 → 144.9)", () => {
    expect([stored("GBP", "2000-01"), stored("GBP", "2026-10")]).toEqual([71.9, 144.9]);
    expect(run({ amount: 100, currency: "GBP", from: "2000-01", to: "2026-10" })).toEqual({
      amount: 100,
      value: 201.53,
      change: 101.53,
      annual: 2.65,
      months: 321,
    });
  });

  it("goes back in time: 100 USD in October 2026 is 50.01 in January 2000", () => {
    // The change runs from the "from" month to the "to" month; the yearly rate is the same as
    // forward, the rate from the earlier month to the later one.
    expect(run({ amount: 100, currency: "USD", from: "2026-10", to: "2000-01" })).toEqual({
      amount: 100,
      value: 50.01,
      change: -49.99,
      annual: 2.62,
      months: -321,
    });
  });

  it("falling prices: USD January 1929 to January 1933 (17.1 → 12.9)", () => {
    expect(run({ amount: 100, currency: "USD", from: "1929-01", to: "1933-01" })).toEqual({
      amount: 100,
      value: 75.44,
      change: -24.56,
      annual: -6.8,
      months: 48,
    });
  });

  it("has no yearly rate under 12 months", () => {
    expect(run({ amount: 250.55, currency: "GBP", from: "2026-01", to: "2026-10" })).toEqual({
      amount: 250.55,
      value: 260.25,
      change: 3.87,
      annual: null,
      months: 9,
    });
    // Around the USD gap: September to November 2025 is fine, only October has no value.
    expect(run({ amount: 100, currency: "USD", from: "2025-09", to: "2025-11" })).toEqual({
      amount: 100,
      value: 99.79,
      change: -0.21,
      annual: null,
      months: 2,
    });
    const same = run({ amount: 5, currency: "EUR", from: "2010-05", to: "2010-05" });
    expect(same).toEqual({ amount: 5, value: 5, change: 0, annual: null, months: 0 });
    expect(Object.is(same.change, -0)).toBe(false);
  });

  it("rounds money half up on the exact quotient, not to even and not on floats", () => {
    // Each is an exact tie in decimal; half-even and Math.round on doubles both give one cent less.
    expect(run({ amount: 2.42, currency: "GBP", from: "1988-01", to: "2026-10" }).value).toBe(7.25);
    expect(run({ amount: 6.89, currency: "EUR", from: "1996-01", to: "2025-09" }).value).toBe(
      12.57,
    );
    expect(run({ amount: 36.75, currency: "USD", from: "1913-01", to: "2024-08" }).value).toBe(
      1180.49,
    );
  });

  it("is exact at the largest amount over the longest span", () => {
    expect(run({ amount: 1_000_000_000, currency: "USD", from: "1913-01", to: "2026-10" })).toEqual(
      {
        amount: 1_000_000_000,
        value: 34_439_897_959.18,
        change: 3343.99,
        annual: 3.16,
        months: 1365,
      },
    );
    expect(run({ amount: 100, currency: "EUR", from: "1996-01", to: "2026-10" })).toMatchObject({
      value: 190.13,
      change: 90.13,
      annual: 2.11,
    });
  });
});

describe("validateInflation", () => {
  const base: InflationInput = { amount: 100, currency: "USD", from: "2000-01", to: "2026-10" };

  it("rejects the USD gap month without a neighbor or interpolation", () => {
    expect(validateInflation({ ...base, from: "2025-10" }, spans)).toEqual([
      { key: "from", code: "gap" },
    ]);
    expect(validateInflation({ ...base, to: "2025-10" }, spans)).toEqual([
      { key: "to", code: "gap" },
    ]);
    // The gap is USD's alone.
    expect(validateInflation({ ...base, currency: "GBP", to: "2025-10" }, spans)).toEqual([]);
  });

  it("rejects months outside each series' own range", () => {
    expect(validateInflation({ ...base, currency: "EUR", from: "1995-12" }, spans)).toEqual([
      { key: "from", code: "range" },
    ]);
    expect(validateInflation({ ...base, currency: "GBP", from: "1987-12" }, spans)).toEqual([
      { key: "from", code: "range" },
    ]);
    expect(validateInflation({ ...base, from: "1912-12" }, spans)).toEqual([
      { key: "from", code: "range" },
    ]);
    // One month past each series' own last month (the series may end in different months).
    for (const code of INFLATION_CURRENCIES) {
      const to = addMonths(spans[code]?.lastPeriod ?? "", 1);
      expect(validateInflation({ ...base, currency: code, to }, spans)).toEqual([
        { key: "to", code: "range" },
      ]);
    }
  });

  it("rejects malformed months, unknown currencies and bad amounts", () => {
    for (const from of ["2000-13", "2000-1", "", "2000-01-01", "abc"]) {
      expect(validateInflation({ ...base, from }, spans)).toEqual([{ key: "from", code: "date" }]);
    }
    expect(validateInflation({ ...base, currency: "JPY" }, spans)).toEqual([
      { key: "currency", code: "choice" },
    ]);
    expect(validateInflation({ ...base, amount: Number.NaN }, spans)).toEqual([
      { key: "amount", code: "number" },
    ]);
    for (const amount of [-1, 0, 0.001, 1_000_000_000.01]) {
      expect(validateInflation({ ...base, amount }, spans)).toEqual([
        { key: "amount", code: "range" },
      ]);
    }
    expect(validateInflation({ ...base, amount: 10.555 }, spans)).toEqual([
      { key: "amount", code: "decimals" },
    ]);
    expect(validateInflation({ ...base, amount: 0.01 }, spans)).toEqual([]);
    expect(validateInflation({ ...base, amount: 1_000_000_000 }, spans)).toEqual([]);
  });

  it("periodIssue tells the island which months to disable", () => {
    const usd = spans["USD"] as SeriesSpan;
    expect(periodIssue(usd, "2025-10")).toBe("gap");
    expect(periodIssue(usd, "1913-01")).toBeUndefined();
    expect(periodIssue(usd, "1912-12")).toBe("range");
    expect(periodIssue(usd, "2025-1")).toBe("date");
  });
});

describe("calculateInflation never returns NaN or Infinity", () => {
  const values = { from: 100, to: 110 };
  const good: InflationInput = { amount: 100, currency: "EUR", from: "2020-01", to: "2021-01" };

  it("throws a RangeError on every invalid input", () => {
    const bad: [InflationInput, { from: number; to: number }][] = [
      [{ ...good, amount: Number.NaN }, values],
      [{ ...good, amount: -5 }, values],
      [{ ...good, amount: 0 }, values],
      [{ ...good, amount: Number.POSITIVE_INFINITY }, values],
      [{ ...good, currency: "JPY" }, values],
      [{ ...good, currency: "" }, values],
      [{ ...good, from: "2020-13" }, values],
      [{ ...good, to: "" }, values],
      [good, { from: 0, to: 110 }],
      [good, { from: 100, to: Number.NaN }],
      [good, { from: -1, to: 110 }],
      [good, { from: 100, to: Number.POSITIVE_INFINITY }],
    ];
    for (const [input, index] of bad) {
      expect(() => calculateInflation(input, index)).toThrow(RangeError);
    }
  });

  it("returns finite numbers for a valid input", () => {
    const result = calculateInflation(good, values);
    expect(result).toEqual({ amount: 100, value: 110, change: 10, annual: 10, months: 12 });
    for (const value of [result.value, result.change, result.annual]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});
