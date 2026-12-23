import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { loadTaxRates } from "../../data/tax-rates";
import type { TaxRatesDataset } from "../../data/tax-rates/schema";
import "../../i18n/vat";
import { fillPlaceholders } from "../../lib/content/placeholders";
import { exampleResolver } from "../../lib/content/worked-example";
import type { StateOf } from "../../lib/url-state";
import { datasetTextOf } from "./dataset-text";
import { islandData } from "./island-data";
import tool from "./tool";
import {
  CUSTOM,
  codec,
  countryChoices,
  DEFAULTS,
  decodeState,
  evaluate,
  type FIELDS,
  marginParams,
  NEXT_STEP,
  rateChoices,
  shareState,
  type VatContext,
  type VatFormats,
  type VatRates,
  vatCodec,
  vatRates,
} from "./vat-tool";

const CONTENT = readFileSync("src/content/tools/vat-calculator/en.md", "utf8");
const frontmatter = (key: string) => new RegExp(`^${key}: "(.*)"$`, "m").exec(CONTENT)?.[1] ?? "";

let dataset: TaxRatesDataset;
let all: VatRates;
let seed: VatRates;

beforeAll(async () => {
  dataset = await loadTaxRates();
  all = vatRates(dataset);
  seed = islandData(dataset, "en").data;
});

const format: VatFormats = {
  money: (value, currency) => `${currency} ${value.toFixed(currency === "JPY" ? 0 : 2)}`,
  percent: (rate) => `${rate}%`,
  number: (value) => String(value),
};

const context = (loaded = true, rates?: VatRates): VatContext => ({
  locale: "en",
  format,
  rates: rates ?? (loaded ? all : seed),
  loaded,
  fallbackCurrency: "GBP",
});

const draft = (values: Record<string, string | number | null> = {}) => ({
  ...codec.defaults,
  ...values,
});

/** As the island shares it: shareState returns the codec's fields, loosely typed. */
const share = (values: Parameters<typeof draft>[0]) =>
  shareState(draft(values)) as StateOf<typeof FIELDS>;

const ukStandard = () =>
  all.rows.find((row) => row.country === "GB" && row.rateType === "standard")?.rate;

describe("the page and the data agree", () => {
  it("opens on the page's worked example", () => {
    const example = /^example:\n((?: {2}.+\n)+)/m.exec(CONTENT)?.[1] ?? "";
    expect(example).toContain(`mode: "${DEFAULTS.mode}"\n`);
    expect(example).toContain(`amount: ${DEFAULTS.amount}\n`);
    expect(example).toContain(`country: "${DEFAULTS.country}"\n`);
    expect(example).toContain(`rateType: "${DEFAULTS.rateType}"\n`);
    expect(example).toContain(`currency: "${seed.rows[0]?.currency}"\n`);
    expect(codec.defaults).toMatchObject(DEFAULTS);
  });

  it("types the UK standard rate in the title and description only as the dataset stores it", () => {
    // Placeholders would not fit the title's 60 characters, so the rate is typed there and checked.
    const rate = ukStandard();
    expect(rate).toBeDefined();
    for (const text of [frontmatter("title"), frontmatter("description")]) {
      const typed = [...text.matchAll(/(\d+(?:\.\d+)?)%/g)].map((match) => match[1]);
      expect(typed, text).toEqual([rate]);
      expect(text).toContain(`UK ${rate}%`);
    }
  });

  it("links every VAT source of the dataset in Sources, at the dataset's URL, and no other", () => {
    const sources = CONTENT.slice(CONTENT.indexOf("## Sources"), CONTENT.indexOf("Other facts"));
    const linked = [...sources.matchAll(/\]\((https:[^)]+)\)/g)].map((match) => match[1]);
    const ids = [...Object.keys(all.sources), "eu-tedb"];
    expect(linked.toSorted()).toEqual(ids.map((id) => dataset.sources[id]?.url).toSorted());
  });

  it("prints the example from the stored rates: 1/6 of a gross price is VAT at 20%", () => {
    const resolve = exampleResolver(tool, { ...DEFAULTS, currency: "GBP" }, "en");
    const fill = (text: string) => fillPlaceholders(text, resolve);
    expect(fill("{{result.vat.rate}} {{result.vat.multiplier}} {{result.vat.fraction}}")).toBe(
      "20% 1.20 1/6",
    );
    expect(fill("{{result.add.net}} {{result.add.vat}} {{result.add.gross}}")).toBe(
      "£100.00 £20.00 £120.00",
    );
    expect(fill("{{result.remove.gross}} {{result.remove.net}}")).toBe("£120.00 £100.00");
    expect(fill("{{result.mistake.off}} {{result.mistake.wrong}}")).toBe("£24.00 £96.00");
    expect(fill("{{result.vat.reduced}} {{result.vat.reducedFraction}}")).toBe("5% 1/21");
    expect(fill("{{result.reducedRemove.net}} {{result.reducedRemove.vat}}")).toBe("£114.29 £5.71");
    expect(fill("{{result.countries}} {{result.euCountries}}")).toBe("35 27");
    // The house list style: no serial comma.
    expect(fill("{{result.others}}")).toBe(
      "United Kingdom, Norway, Switzerland, Iceland, United Arab Emirates, Bahrain, Oman and Japan",
    );
  });
});

describe("the Arabic page", () => {
  const AR = readFileSync("src/content/tools/vat-calculator/ar.md", "utf8");

  it("opens on its worked example: the UAE's standard rate, in AED", () => {
    const example = /^example:\n((?: {2}.+\n)+)/m.exec(AR)?.[1] ?? "";
    const { data } = islandData(dataset, "ar");
    expect(new Set(data.rows.map((row) => row.country))).toEqual(new Set(["AE"]));
    expect(example).toContain('country: "AE"\n');
    expect(example).toContain(`currency: "${data.rows[0]?.currency}"\n`);
    expect(example).toContain(`mode: "${DEFAULTS.mode}"\n`);
    expect(example).toContain(`amount: ${DEFAULTS.amount}\n`);
  });

  it("leaves its own default country out of a link, and decodes a link against it", () => {
    const ae = vatCodec("AE");
    expect(vatCodec("GB").encode({ ...codec.defaults, amount: 200 })).toBe("v=1&a=200");
    expect(ae.defaults.country).toBe("AE");
    expect(ae.encode({ ...ae.defaults, amount: 200 })).toBe("v=1&a=200");
    expect(decodeState("v=1&a=200", ae).state["country"]).toBe("AE");
    expect(decodeState("v=1&k=ae", ae)).toMatchObject({ state: { country: "AE" }, replaced: true });
    expect(ae.encode({ ...ae.defaults, country: "GB" })).toBe("v=1&k=GB");
  });

  it("has a reviewed translation of every dataset text it shows, and no other", () => {
    const text = datasetTextOf("ar");
    if (!text) throw new Error("no Arabic dataset text");
    const vat = dataset.rates.filter((row) => row.tax === "vat" && row.level === "national");
    const ids = [...new Set(vat.map((row) => row.source)), "eu-tedb"];
    const names = [
      ...vat.map((row) => row.taxName),
      ...vat.flatMap((row) => (row.label === undefined ? [] : [row.label])),
      ...ids.map((id) => dataset.sources[id]?.authority ?? id),
    ];
    const titles = Object.keys(all.sources).map((id) => dataset.sources[id]?.title ?? id);
    expect(Object.keys(text.names).toSorted()).toEqual([...new Set(names)].toSorted());
    expect(Object.keys(text.titles).toSorted()).toEqual([...new Set(titles)].toSorted());
    for (const value of [...Object.values(text.names), ...Object.values(text.titles)])
      expect(value).toMatch(/\p{Script=Arabic}/u);
  });

  it("prints its example from the UAE's stored rate, names and dates in Arabic", () => {
    const resolve = exampleResolver(tool, { ...DEFAULTS, country: "AE", currency: "AED" }, "ar");
    const fill = (text: string) =>
      fillPlaceholders(text, resolve)
        .replace(/\p{Cf}/gu, "")
        .replace(/\u00a0/g, " ");
    expect(fill("{{result.vat.rate}} {{result.vat.multiplier}} {{result.vat.fraction}}")).toBe(
      "5% 1.05 1/21",
    );
    expect(fill("{{result.add.gross}}")).toBe("105.00 د.إ.");
    expect(fill("{{result.mistake.off}} {{result.mistake.wrong}}")).toBe("5.25 د.إ. 99.75 د.إ.");
    expect(fill("{{result.vat.country}}")).toBe("الإمارات العربية المتحدة");
    expect(fill("{{result.mode}}")).toBe("أضف الضريبة");
    expect(fill("{{result.rates.bh.standard}} {{result.rates.om.zero}}")).toBe("10% 0%");
    expect(fill("{{result.sources.aeFta.authority}}")).toBe("الهيئة الاتحادية للضرائب (الإمارات)");
    expect(fill("{{result.sources.euTedb.checked}}")).toMatch(
      /^\d{1,2} \p{Script=Arabic}+ \d{4}$/u,
    );
    expect(() => fill("{{result.vat.reduced}}")).toThrow(/unknown key "reduced"/);
  });

  it("links every VAT source of the dataset in Sources, at the dataset's URL, and no other", () => {
    const sources = AR.slice(AR.indexOf("## المصادر"), AR.indexOf("حقائق أخرى"));
    const linked = [...sources.matchAll(/\]\((https:[^)]+)\)/g)].map((match) => match[1]);
    const ids = [...Object.keys(all.sources), "eu-tedb"];
    expect(linked.toSorted()).toEqual(ids.map((id) => dataset.sources[id]?.url).toSorted());
  });
});

describe("the fragment", () => {
  it("round-trips a dataset country and a custom rate, writing the custom fields only then", () => {
    const uk = share({ amount: 120, mode: "remove", rateType: "reduced-1", rate: 7 });
    expect(codec.encode(uk)).toBe("v=1&a=120&m=remove&t=reduced-1");
    const custom = share({ country: CUSTOM, rate: 8.875, currency: "USD", rateType: "zero" });
    const hash = codec.encode(custom);
    expect(hash).toBe("v=1&c=USD&k=custom&r=8.875");
    expect(decodeState(hash)).toEqual({ state: { ...codec.defaults, ...custom }, replaced: false });
  });

  it("replaces a malformed value with its default and says so", () => {
    for (const hash of ["v=1&k=gb", "v=1&k=G1", "v=1&t=reduced", "v=1&c=XXX", "v=1&m=both"]) {
      const { state, replaced } = decodeState(hash);
      expect(replaced, hash).toBe(true);
      expect(state, hash).toMatchObject({
        country: DEFAULTS.country,
        rateType: DEFAULTS.rateType,
        mode: DEFAULTS.mode,
        currency: "",
      });
    }
  });

  it("keeps a well-formed country the dataset lacks, so the page can report it", () => {
    const { state, replaced } = decodeState("v=1&k=US");
    expect(replaced).toBe(false);
    expect(state["country"]).toBe("US");
    const outcome = evaluate(state, context());
    expect(outcome.kind).toBe("invalid");
    if (outcome.kind === "invalid") expect(outcome.errors.get("country")).toMatch(/United States/);
    expect(countryChoices(all, "US", true, "en").find((c) => c.value === "US")).toMatchObject({
      disabled: true,
    });
  });
});

describe("evaluate", () => {
  it("adds and removes VAT at the stored UK rate, from the server's seed before the dataset loads", () => {
    const add = evaluate(draft(), context(false));
    expect(add).toMatchObject({ kind: "ok", currency: "GBP", net: 100 });
    if (add.kind === "ok") {
      expect(add.items.map((item) => item.value)).toEqual([
        "GBP 100.00",
        "GBP 20.00",
        "GBP 120.00",
      ]);
      expect(add.items.find((item) => item.primary)?.key).toBe("gross");
    }
    const remove = evaluate(draft({ mode: "remove", amount: 120 }), context(false));
    expect(remove).toMatchObject({ kind: "ok", net: 100 });
    if (remove.kind === "ok") expect(remove.items.find((item) => item.primary)?.key).toBe("net");
  });

  it("waits for the dataset for a country the seed lacks, then uses its currency", () => {
    expect(evaluate(draft({ country: "JP" }), context(false)).kind).toBe("pending");
    const jp = evaluate(draft({ country: "JP", amount: 1000 }), context());
    expect(jp).toMatchObject({ kind: "ok", currency: "JPY" });
    if (jp.kind === "ok") expect(jp.items[1]?.value).toBe("JPY 100");
  });

  it("reports a rate type the country does not have", () => {
    const outcome = evaluate(draft({ country: "DK", rateType: "reduced-1" }), context());
    expect(outcome.kind).toBe("invalid");
    if (outcome.kind === "invalid") expect(outcome.errors.has("rateType")).toBe(true);
    const choices = rateChoices(
      all.rows.filter((row) => row.country === "DK"),
      "reduced-1",
      format.percent,
      true,
      "en",
    );
    expect(choices.at(-1)).toMatchObject({ value: "reduced-1", disabled: true });
  });

  it("works out a custom rate in the chosen currency and rejects one out of range", () => {
    const ok = evaluate(
      draft({ country: CUSTOM, rate: 8.875, currency: "USD", amount: 100 }),
      context(),
    );
    expect(ok).toMatchObject({ kind: "ok", currency: "USD" });
    if (ok.kind === "ok") expect(ok.items.map((item) => item.value)[1]).toBe("USD 8.88");
    for (const rate of [100.5, -1, 1.23456, null]) {
      const outcome = evaluate(draft({ country: CUSTOM, rate }), context());
      expect(outcome.kind, String(rate)).toBe("invalid");
      if (outcome.kind === "invalid") expect(outcome.errors.has("rate"), String(rate)).toBe(true);
    }
  });

  it("rejects an empty, negative or too large amount, never returning NaN", () => {
    for (const amount of [null, -1, 1e10, 0.001]) {
      const outcome = evaluate(draft({ amount }), context());
      expect(outcome.kind, String(amount)).toBe("invalid");
    }
    const zero = evaluate(draft({ amount: 0 }), context());
    expect(zero).toMatchObject({ kind: "ok", net: 0 });
  });
});

describe("the next step", () => {
  it("passes the net amount and the currency to the profit margin calculator", () => {
    expect(NEXT_STEP.to).toBe("profit-margin-calculator");
    expect(marginParams({ net: 100, currency: "GBP" })).toEqual({ p: "100", c: "GBP" });
    expect(marginParams({ net: 1234.567, currency: "BHD" })).toEqual({ p: "1234.567", c: "BHD" });
    expect(marginParams({ net: Number.NaN, currency: "GBP" })).toEqual({});
    expect(marginParams({})).toEqual({});
  });
});
