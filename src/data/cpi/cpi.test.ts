import { describe, expect, it } from "vitest";
import { cpiValue, loadCpiDataset } from "./index";
import {
  addMonths,
  CPI_MAX_AGE_DAYS,
  type CpiDataset,
  cpiAgeDays,
  monthIndex,
  staleCurrencies,
  validateCpiDataset,
} from "./schema";

const dataset = await loadCpiDataset();
const clone = (): CpiDataset => structuredClone(dataset);

describe("CPI dataset schema", () => {
  it("is valid", () => {
    expect(validateCpiDataset(dataset)).toEqual([]);
  });

  it("offers USD, EUR and GBP only (TRY excluded: no reliable official index)", () => {
    expect(Object.keys(dataset.currencies).sort()).toEqual(["EUR", "GBP", "USD"]);
  });

  it("rejects a series without a licence clause or a source date", () => {
    const data = clone();
    const usd = data.currencies["USD"];
    if (usd === undefined) throw new Error("no USD");
    usd.source.licence.clause = " ";
    usd.source.retrieved = "2026-13-01";
    expect(validateCpiDataset(data)).toEqual([
      'currencies.USD.source.retrieved: not a "YYYY-MM-DD" date',
      "currencies.USD.source.licence.clause: missing",
    ]);
  });

  it("rejects a value count that does not match the months, and a non-ISO code", () => {
    const data = clone();
    const gbp = data.currencies["GBP"];
    if (gbp === undefined) throw new Error("no GBP");
    gbp.values.push(150);
    data.currencies["XXX"] = structuredClone(gbp);
    const issues = validateCpiDataset(data);
    expect(issues).toContain(
      `currencies.GBP.values: ${gbp.values.length} values for ${gbp.values.length - 1} months`,
    );
    expect(issues).toContain("currencies.XXX: not an ISO 4217 code");
  });

  it("rejects a null without a gap entry, a gap without a null, and a gap at either end", () => {
    const data = clone();
    const eur = data.currencies["EUR"];
    const usd = data.currencies["USD"];
    if (eur === undefined || usd === undefined) throw new Error("no EUR or USD");
    eur.values[12] = null;
    eur.values[0] = null;
    usd.gaps = [];
    expect(validateCpiDataset(data)).toEqual([
      "currencies.USD.gaps: [] do not match the null values [2025-10]",
      "currencies.EUR.values: the first month is a gap",
      "currencies.EUR.gaps: [] do not match the null values [1996-01, 1997-01]",
    ]);
  });

  it("rejects a value that is zero, negative or not a number, and a last month not yet over", () => {
    const data = clone();
    const gbp = data.currencies["GBP"];
    if (gbp === undefined) throw new Error("no GBP");
    gbp.values[1] = 0;
    (gbp.values as unknown[])[2] = "49.1";
    gbp.source.published = `${gbp.source.lastPeriod}-28`;
    expect(validateCpiDataset(data)).toEqual([
      `currencies.GBP.source: lastPeriod ${gbp.source.lastPeriod} is not before the month it was published`,
    ]);
    gbp.source.published = dataset.currencies["GBP"]?.source.published ?? "";
    expect(validateCpiDataset(data)).toEqual([
      "currencies.GBP.values[1]: not a positive number or null",
      "currencies.GBP.values[2]: not a positive number or null",
    ]);
  });

  it("rejects a full snapshot whose hash differs from the download's", () => {
    const data = clone();
    const download = data.currencies["EUR"]?.source.downloads[0];
    if (download === undefined) throw new Error("no EUR download");
    download.snapshotSha256 = "0".repeat(64);
    expect(validateCpiDataset(data)).toEqual([
      "currencies.EUR.source.downloads[0]: a full snapshot must have the download's SHA-256",
    ]);
  });
});

describe("CPI coverage and gaps", () => {
  // Each series covers every month from the agency's first published month to its latest.
  it.each([
    ["USD", "1913-01"],
    ["EUR", "1996-01"],
    ["GBP", "1988-01"],
  ])("%s starts in %s and has one value per month up to its last period", (code, first) => {
    const { source, values } = dataset.currencies[code] ?? { source: undefined, values: [] };
    expect(source?.firstPeriod).toBe(first);
    expect(values.length).toBe(
      monthIndex(source?.lastPeriod ?? "") - monthIndex(source?.firstPeriod ?? "") + 1,
    );
  });

  // Series may end in different months (BLS releases about the 10th, ONS and Eurostat about the
  // 18th; an agency can be late), so each one is checked against its own retrieval date only.
  it.each(["USD", "EUR", "GBP"])("%s was fresh when it was retrieved", (code) => {
    const series = dataset.currencies[code];
    if (series === undefined) throw new Error(`no ${code}`);
    expect(cpiAgeDays(series, series.source.retrieved)).toBeLessThanOrEqual(CPI_MAX_AGE_DAYS);
  });

  it("keeps BLS's October 2025 gap as a gap, with BLS's note", () => {
    const usd = dataset.currencies["USD"];
    if (usd === undefined) throw new Error("no USD");
    expect(usd.gaps).toEqual([
      {
        period: "2025-10",
        note: "BLS: Data unavailable due to the 2025 lapse in appropriations",
      },
    ]);
    expect(cpiValue(usd, "2025-10")).toBeNull();
    expect(dataset.currencies["EUR"]?.gaps).toEqual([]);
    expect(dataset.currencies["GBP"]?.gaps).toEqual([]);
  });

  it("returns undefined outside a series", () => {
    const gbp = dataset.currencies["GBP"];
    if (gbp === undefined) throw new Error("no GBP");
    expect(cpiValue(gbp, "1987-12")).toBeUndefined();
    expect(cpiValue(gbp, addMonths(gbp.source.lastPeriod, 1))).toBeUndefined();
  });
});

// Each value below was read on 2026-11-23 from a different official channel than the file the
// refresh downloads, so a parsing slip in scripts/cpi.ts cannot pass on its own data.
describe("CPI spot values against the agencies' own services", () => {
  // BLS Public Data API v1, series CUUR0000SA0 (POST https://api.bls.gov/publicAPI/v1/timeseries/data/).
  it.each([
    ["1913-01", 9.8],
    ["2000-01", 168.8],
    ["2000-06", 172.4],
    ["2025-09", 324.8],
    ["2026-10", 337.511],
  ])("USD %s = %s", (period, value) => {
    const usd = dataset.currencies["USD"];
    if (usd === undefined) throw new Error("no USD");
    expect(cpiValue(usd, period)).toBe(value);
  });

  // Eurostat statistics API 1.0 (JSON-stat), PRC_HICP_MINR geo=EA unit=I25 coicop18=TOTAL:
  // https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/PRC_HICP_MINR?geo=EA&unit=I25&coicop18=TOTAL&freq=M&time=1996-01&time=2015-06&time=2026-10
  it.each([
    ["1996-01", 55.12],
    ["2015-06", 78.23],
    ["2026-10", 104.8],
  ])("EUR %s = %s", (period, value) => {
    const eur = dataset.currencies["EUR"];
    if (eur === undefined) throw new Error("no EUR");
    expect(cpiValue(eur, period)).toBe(value);
  });

  // ONS time series JSON: https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7bt/mm23/data
  it.each([
    ["1988-01", 48.4],
    ["2015-06", 100.2],
    ["2026-10", 144.9],
  ])("GBP %s = %s", (period, value) => {
    const gbp = dataset.currencies["GBP"];
    if (gbp === undefined) throw new Error("no GBP");
    expect(cpiValue(gbp, period)).toBe(value);
  });
});

describe("CPI staleness rule", () => {
  const withSource = (lastPeriod: string, retrieved: string): CpiDataset => {
    const data = clone();
    data.currencies = {
      GBP: structuredClone(dataset.currencies["GBP"]),
    } as CpiDataset["currencies"];
    const gbp = data.currencies["GBP"];
    if (gbp === undefined) throw new Error("no GBP");
    gbp.source.lastPeriod = lastPeriod;
    gbp.source.retrieved = retrieved;
    return data;
  };

  it("counts days from the end of the last month", () => {
    const gbp = withSource("2026-10", "2026-11-20").currencies["GBP"];
    if (gbp === undefined) throw new Error("no GBP");
    expect(cpiAgeDays(gbp, "2026-11-01")).toBe(1);
    expect(cpiAgeDays(gbp, "2026-11-23")).toBe(23);
  });

  it(`is fresh up to ${CPI_MAX_AGE_DAYS} days and stale after`, () => {
    // October ends on the 31st: day 62 is 1 January, day 63 is 2 January.
    expect(staleCurrencies(withSource("2026-10", "2026-11-20"), "2027-01-01")).toEqual([]);
    expect(staleCurrencies(withSource("2026-10", "2026-11-20"), "2027-01-02")).toEqual([
      "GBP: last month 2026-10 is 63 days old (limit 62) and the source was last checked 2026-11-20: run pnpm data:cpi",
    ]);
  });

  it("is not stale while the source was re-checked in the last 7 days (agency late)", () => {
    expect(staleCurrencies(withSource("2026-10", "2026-12-28"), "2027-01-04")).toEqual([]);
    expect(staleCurrencies(withSource("2026-10", "2026-12-28"), "2027-01-05")).toHaveLength(1);
  });

  // Hard only on request, never on an ordinary PR: CPI_FRESHNESS=hard, or
  // `pnpm check:cpi-fresh` (Vitest mode "cpi-fresh"), which the daily cpi-fresh workflow runs.
  // Otherwise a warning, plus a GitHub Actions annotation when it runs there.
  const hard = process.env["CPI_FRESHNESS"] === "hard" || import.meta.env.MODE === "cpi-fresh";
  it(`the repo dataset is fresh today${hard ? " (hard check)" : " (warning only)"}`, () => {
    const stale = staleCurrencies(dataset, new Date().toISOString().slice(0, 10));
    if (hard) expect(stale).toEqual([]);
    else if (stale.length > 0) {
      console.warn(`CPI dataset is stale:\n${stale.join("\n")}`);
      if (process.env["GITHUB_ACTIONS"] === "true")
        for (const line of stale) console.log(`::warning title=CPI dataset stale::${line}`);
    }
  });
});
