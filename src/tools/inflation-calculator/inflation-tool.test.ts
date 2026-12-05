import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { cpiValue, loadCpiDataset } from "../../data/cpi";
import type { CpiDataset } from "../../data/cpi/schema";
import { fillPlaceholders } from "../../lib/content/placeholders";
import { exampleResolver } from "../../lib/content/worked-example";
import type { InflationCurrency } from "../../lib/finance/inflation";
import {
  beforeEuro,
  beforeUkCpi,
  codec,
  currencyOptions,
  DEFAULTS,
  decodeState,
  defaultCurrency,
  evaluate,
  type InflationContext,
  type InflationFormats,
  type IslandData,
  monthChoices,
  monthName,
  periodParts,
  STATE_KEYS,
  shareCodec,
  throughText,
  yearChoices,
} from "./inflation-tool";
import { islandData } from "./island-data";
import tool from "./tool";

const CONTENT = readFileSync("src/content/tools/inflation-calculator/en.md", "utf8");

let dataset: CpiDataset;
let data: IslandData;

beforeAll(async () => {
  dataset = await loadCpiDataset();
  data = islandData(dataset);
});

const format: InflationFormats = {
  money: (value) => `$${value.toFixed(2)}`,
  change: (value) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`,
  percent: (value) => `${value.toFixed(2)}%`,
  number: (value) => String(value),
};

function context(currency: InflationCurrency, loaded = true): InflationContext {
  return {
    currency,
    locale: "en",
    format,
    data,
    lookup: (code, period) => {
      if (!loaded) return data[code].seed[period];
      const series = dataset.currencies[code];
      const value = series ? cpiValue(series, period) : undefined;
      return typeof value === "number" ? value : undefined;
    },
  };
}

const draft = (values: Record<string, string | number | null> = {}) => ({
  ...codec.defaults,
  ...values,
});

describe("defaults and the fragment", () => {
  it("open on the page's worked example", () => {
    const example = /^example:\n((?: {2}.+\n)+)/m.exec(CONTENT)?.[1] ?? "";
    expect(example).toContain(`amount: ${DEFAULTS.amount}\n`);
    expect(example).toContain(`from: "${DEFAULTS.from}"\n`);
    expect(example).toContain(`to: "${DEFAULTS.to}"\n`);
    expect(codec.defaults).toEqual({ ...DEFAULTS, currency: "auto" });
  });

  it("round-trips a state and keeps a gap or out-of-range month to report it", () => {
    const state = { amount: 12.345, currency: "GBP", from: "1990-03", to: "2025-10" } as const;
    const hash = codec.encode(state);
    expect(hash).toBe("v=1&a=12.345&c=GBP&f=1990-03&t=2025-10");
    expect(decodeState(hash)).toEqual({ state, replaced: false });
    expect(Object.values(STATE_KEYS)).toEqual(["a", "c", "f", "t"]);
  });

  it("writes both months into every shared link, and nothing for the default state", () => {
    expect(shareCodec.encode(codec.defaults)).toBe("");
    expect(shareCodec.encode({ ...codec.defaults, currency: "EUR" })).toBe(
      "v=1&c=EUR&f=2000-01&t=2026-10",
    );
    expect(shareCodec.encode({ ...codec.defaults, amount: 50, currency: "USD" })).toBe(
      "v=1&a=50&c=USD&f=2000-01&t=2026-10",
    );
  });

  it("opens an old link without `t` on the default To month", () => {
    expect(decodeState("v=1&a=50&c=GBP&f=2010-05")).toEqual({
      state: { amount: 50, currency: "GBP", from: "2010-05", to: DEFAULTS.to },
      replaced: false,
    });
  });

  it("replaces a malformed month or an unknown currency with the default, and says so", () => {
    expect(decodeState("v=1&f=2000-13&t=abc")).toEqual({
      state: { ...codec.defaults },
      replaced: true,
    });
    expect(decodeState("v=1&c=JPY").replaced).toBe(true);
    expect(decodeState("v=1&c=JPY").state["currency"]).toBe("auto");
  });

  it("starts in the locale's currency when it has an index, else USD", () => {
    expect(defaultCurrency("en-GB")).toBe("GBP");
    expect(defaultCurrency("de-DE")).toBe("EUR");
    expect(defaultCurrency("en-US")).toBe("USD");
    expect(defaultCurrency("ja-JP")).toBe("USD");
    expect(defaultCurrency("tr-TR")).toBe("USD");
  });
});

describe("month and year choices", () => {
  it("offers each series' own years, plus a chosen year outside it, disabled", () => {
    const eur = yearChoices(data.EUR, "2000");
    expect(eur[0]).toEqual({
      value: data.EUR.lastPeriod.slice(0, 4),
      label: data.EUR.lastPeriod.slice(0, 4),
    });
    expect(eur.at(-1)).toEqual({ value: "1996", label: "1996" });
    expect(yearChoices(data.EUR, "1990").at(-1)).toEqual({
      value: "1990",
      label: "1990",
      disabled: true,
    });
    expect(yearChoices(data.USD, "1913").at(-1)?.value).toBe("1913");
  });

  it("disables the gap month and the months past the series' last month", () => {
    const usd2025 = monthChoices(data.USD, "2025", "en");
    expect(usd2025.map((choice) => choice.label)[0]).toBe("January");
    expect(usd2025.filter((choice) => choice.disabled).map((choice) => choice.value)).toEqual([
      "10",
    ]);
    const last = data.USD.lastPeriod;
    const tail = monthChoices(data.USD, last.slice(0, 4), "en");
    const after = tail.filter((choice) => choice.value > last.slice(5, 7));
    expect(after.every((choice) => choice.disabled)).toBe(true);
    expect(monthChoices(data.GBP, "2025", "en").some((choice) => choice.disabled)).toBe(false);
  });

  it("splits a month into its parts", () => {
    expect(periodParts("2025-10")).toEqual({ year: "2025", month: "10" });
    expect(periodParts("nope")).toEqual({ year: "", month: "" });
    expect(monthName("2026-10", "en")).toBe("October 2026");
  });
});

describe("evaluate", () => {
  it("shows the default result from the page's seed values, before the dataset loads", () => {
    const outcome = evaluate(draft(), context("USD", false));
    expect(outcome).toMatchObject({
      kind: "ok",
      message: "$100.00 in January 2000 had the same buying power as $199.95 in October 2026.",
    });
    if (outcome.kind !== "ok") throw new Error("expected a result");
    expect(outcome.items.map(({ key, value }) => [key, value])).toEqual([
      ["value", "$199.95"],
      ["change", "+99.95%"],
      ["annual", "2.62%"],
    ]);
    expect(outcome.items[0]?.label).toBe("Value in October 2026");
  });

  it("waits for the dataset for any other month", () => {
    expect(evaluate(draft({ from: "1990-01" }), context("USD", false))).toEqual({
      kind: "pending",
    });
    expect(evaluate(draft({ from: "1990-01" }), context("USD")).kind).toBe("ok");
  });

  it("labels the yearly rate in calendar order when going back in time", () => {
    const outcome = evaluate(draft({ from: "2026-10", to: "2000-01" }), context("USD"));
    if (outcome.kind !== "ok") throw new Error("expected a result");
    expect(outcome.items.map(({ key, value, note }) => [key, value, note])).toEqual([
      ["value", "$50.01", undefined],
      ["change", "-49.99%", "From October 2026 to January 2000."],
      ["annual", "2.62%", "Compound average per year from January 2000 to October 2026."],
    ]);
  });

  it("reports a gap and an out-of-range month on their field, with no result", () => {
    const gap = evaluate(draft({ to: "2025-10" }), context("USD"));
    expect(gap).toEqual({
      kind: "invalid",
      errors: new Map([
        [
          "to",
          "There is no index value for October 2025 (BLS: Data unavailable due to the 2025 lapse in appropriations). Choose another month.",
        ],
      ]),
    });
    const early = evaluate(draft({ from: "1990-01" }), context("EUR"));
    expect(early).toEqual({
      kind: "invalid",
      errors: new Map([
        [
          "from",
          `EUR data runs from January 1996 to ${monthName(data.EUR.lastPeriod, "en")}. Choose a month in that range.`,
        ],
      ]),
    });
  });

  it("reports empty, negative and over-precise amounts", () => {
    const message = (amount: number | null) => {
      const outcome = evaluate(draft({ amount }), context("GBP"));
      return outcome.kind === "invalid" ? outcome.errors.get("amount") : undefined;
    };
    expect(message(null)).toBe("Enter a number.");
    expect(message(-5)).toBe("Enter an amount from 0.01 to 1000000000.");
    expect(message(0)).toBe("Enter an amount from 0.01 to 1000000000.");
    expect(message(1.005)).toBe("Use at most 2 decimal places.");
  });

  it("flags a euro result before the euro existed", () => {
    expect(beforeEuro("EUR", draft({ from: "1998-12" }))).toBe(true);
    expect(beforeEuro("EUR", draft({ from: "1999-01" }))).toBe(false);
    expect(beforeEuro("USD", draft({ from: "1998-12" }))).toBe(false);
  });

  it("flags a pound result before the UK CPI started, from ONS estimates", () => {
    expect(beforeUkCpi("GBP", draft({ from: "1995-12" }))).toBe(true);
    expect(beforeUkCpi("GBP", draft({ to: "1988-01" }))).toBe(true);
    expect(beforeUkCpi("GBP", draft({ from: "1996-01", to: "2026-10" }))).toBe(false);
    expect(beforeUkCpi("GBP", draft({ from: "1990-13" }))).toBe(false);
    expect(beforeUkCpi("USD", draft({ from: "1990-01" }))).toBe(false);
    expect(beforeUkCpi("EUR", draft({ from: "1990-01" }))).toBe(false);
  });
});

describe("data lines and sources", () => {
  it("gives each currency its own 'data through' month and credit line", () => {
    for (const code of ["USD", "EUR", "GBP"] as const) {
      const source = dataset.currencies[code]?.source;
      expect(throughText(code, data, "en")).toBe(
        `${code} data through ${monthName(source?.lastPeriod ?? "", "en")}.`,
      );
      expect(data[code].attribution).toBe(source?.attribution);
    }
    expect(data.USD.gapNotes["2025-10"]).toMatch(/lapse in appropriations/);
    expect(currencyOptions("en").map((option) => option.value)).toEqual(["USD", "EUR", "GBP"]);
  });

  it("passes the island only the default months' index values", () => {
    for (const code of ["USD", "EUR", "GBP"] as const) {
      expect(Object.keys(data[code].seed)).toEqual([DEFAULTS.from, DEFAULTS.to]);
    }
  });

  it("links each series' page and terms from the dataset's metadata in the Sources", () => {
    const sources = /^## Sources\n([\s\S]*?)^## /m.exec(CONTENT)?.[1] ?? "";
    for (const series of Object.values(dataset.currencies)) {
      expect(sources).toContain(`(${series.source.pageUrl})`);
      expect(sources).toContain(`(${series.source.licence.clauseUrl})`);
    }
    expect(sources).toMatch(/calculated from Eurostat's data/);
    expect(sources).toMatch(/Eurostat is not responsible/);
  });

  it("prints the fixed euro conversion rates exactly as fixed", () => {
    const resolve = exampleResolver(tool, { ...DEFAULTS }, "en");
    expect(fillPlaceholders("{{result.euro.dem}} {{result.euro.frf}}", resolve)).toBe(
      "1.95583 6.55957",
    );
  });
});
