import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { collapse, evidenceText, parseEvidence, statesRate } from "./evidence";
import { loadTaxRates, rateFraction } from "./index";
import {
  checkedAgeDays,
  compareRates,
  isCountryCode,
  isDate,
  isRate,
  staleSources,
  TAX_RATES_MAX_AGE_DAYS,
  type TaxRate,
  type TaxRatesDataset,
  validateTaxRates,
} from "./schema";

const dataset = await loadTaxRates();
const clone = (): TaxRatesDataset => structuredClone(dataset);
const first = (data: TaxRatesDataset): TaxRate => {
  const row = data.rates[0];
  if (row === undefined) throw new Error("no rows");
  return row;
};

const EVIDENCE_DIR = new URL("./evidence/", import.meta.url);
const evidence = new Map(
  readdirSync(EVIDENCE_DIR)
    .filter((name) => name.endsWith(".txt"))
    .map((name) => [
      name.slice(0, -4),
      parseEvidence(readFileSync(new URL(name, EVIDENCE_DIR), "utf8")),
    ]),
);
const evidenceOf = (source: string) => {
  const found = evidence.get(source);
  if (found === undefined) throw new Error(`no evidence/${source}.txt`);
  return found;
};

describe("tax rates schema", () => {
  it("is valid", () => {
    expect(validateTaxRates(dataset)).toEqual([]);
  });

  it("rejects a row without a source, a rates-checked date or an excerpt", () => {
    const data = clone();
    const row = first(data) as Partial<TaxRate>;
    delete row.source;
    delete row.checked;
    row.excerpt = " ";
    expect(validateTaxRates(data)).toEqual([
      "rates[0].source: missing",
      'rates[0].checked: not a "YYYY-MM-DD" date',
      "rates[0].excerpt: missing",
    ]);
  });

  it("rejects a source that is not listed, and a source without an https URL", () => {
    const data = clone();
    first(data).source = "xx-unknown";
    const source = data.sources["gb-hmrc"];
    if (source === undefined) throw new Error("no gb-hmrc");
    source.url = "http://www.gov.uk/vat-rates";
    expect(validateTaxRates(data)).toEqual([
      "sources.gb-hmrc.url: not an https URL",
      'rates[0].source: "xx-unknown" is not in sources',
    ]);
  });

  it("rejects a malformed date, a date after lastUpdated and an impossible day", () => {
    const data = clone();
    first(data).checked = "30/11/2026";
    const second = data.rates[1];
    const third = data.rates[2];
    if (second === undefined || third === undefined) throw new Error("too few rows");
    second.checked = "2099-01-01";
    third.checked = "2026-02-30";
    expect(validateTaxRates(data)).toEqual([
      'rates[0].checked: not a "YYYY-MM-DD" date',
      "rates[1].checked: after lastUpdated",
      'rates[2].checked: not a "YYYY-MM-DD" date',
    ]);
  });

  it.each(["100.5", "-1", "101", "1e1", "20.0", "08", "5.", ".5", "12.34567", " 20", ""])(
    "rejects the rate %j",
    (rate) => {
      const data = clone();
      first(data).rate = rate;
      expect(validateTaxRates(data)).toEqual(["rates[0].rate: not a percent from 0 to 100"]);
    },
  );

  it.each(["0", "0.9", "2.1", "9.975", "25.5", "100"])("accepts the rate %j", (rate) => {
    expect(isRate(rate)).toBe(true);
  });

  it("rejects a duplicate row", () => {
    const data = clone();
    data.rates.push(structuredClone(first(data)));
    expect(validateTaxRates(data)).toEqual([
      `rates[${data.rates.length - 1}]: duplicate of AT/vat/standard`,
      "AT/vat: not exactly one standard rate",
    ]);
  });

  it("rejects a non-zero zero rate, a zero standard rate and an unknown rate type", () => {
    const data = clone();
    const zero = data.rates.find((row) => row.rateType === "zero");
    if (zero === undefined) throw new Error("no zero rate");
    zero.rate = "1";
    first(data).rate = "0";
    const index = data.rates.indexOf(zero);
    expect(validateTaxRates(data)).toEqual([
      "rates[0].rate: 0 is the zero rate's only value",
      `rates[${index}].rate: 0 is the zero rate's only value`,
    ]);
    const other = clone();
    (first(other) as { rateType: string }).rateType = "reduced";
    expect(validateTaxRates(other)).toEqual([
      "rates[0].rateType: not standard, reduced-N, super-reduced, parking or zero",
    ]);
  });

  it("rejects reduced rates that skip a number or are not in ascending order", () => {
    const data = clone();
    const at = data.rates.filter((row) => row.country === "AT");
    const [, low, high] = at;
    if (low === undefined || high === undefined) throw new Error("AT has no two reduced rates");
    high.rate = "9";
    expect(validateTaxRates(data)).toEqual(["AT/vat: reduced-2 is not above reduced-1"]);
    high.rate = "13";
    high.rateType = "reduced-3";
    expect(validateTaxRates(data)).toEqual(["AT/vat: reduced rates are not numbered 1…2"]);
  });

  it("rejects a tax without a standard rate, and rows of one tax that disagree", () => {
    const data = clone();
    data.rates = data.rates.filter((row) => !(row.country === "DE" && row.rateType === "standard"));
    const de = data.rates.find((row) => row.country === "DE");
    const at = data.rates.find((row) => row.country === "AT" && row.rateType === "reduced-1");
    if (de === undefined || at === undefined) throw new Error("no DE or AT row");
    at.currency = "CHF";
    expect(validateTaxRates(data)).toEqual([
      "AT/vat: rows disagree on currency",
      "DE/vat: not exactly one standard rate",
    ]);
  });

  it("rejects codes that are not ISO: country, subdivision, currency", () => {
    const data = clone();
    first(data).country = "EL";
    const mb = data.rates.find((row) => row.subdivision === "CA-MB");
    if (mb === undefined) throw new Error("no CA-MB");
    mb.subdivision = "US-MB";
    const gb = data.rates.find((row) => row.country === "GB");
    if (gb === undefined) throw new Error("no GB");
    gb.currency = "UKP";
    gb.subdivision = "GB-ENG";
    const issues = validateTaxRates(data);
    expect(issues).toContain("rates[0].country: not an ISO 3166-1 alpha-2 code");
    expect(issues).toContain(
      `rates[${data.rates.indexOf(mb)}].subdivision: not an ISO 3166-2 code of CA`,
    );
    expect(issues).toContain(`rates[${data.rates.indexOf(gb)}].currency: not an ISO 4217 code`);
    expect(issues).toContain(`rates[${data.rates.indexOf(gb)}].subdivision: set on a national row`);
  });

  it("requires localTaxes on every US state row only, with an excerpt for added or none", () => {
    const data = clone();
    const find = (subdivision: string) => {
      const row = data.rates.find((candidate) => candidate.subdivision === subdivision);
      if (row === undefined) throw new Error(`no ${subdivision}`);
      return row;
    };
    const tn = find("US-TN");
    const md = find("US-MD");
    const al = find("US-AL");
    const mb = find("CA-MB");
    delete tn.localTaxes;
    delete tn.localTaxesExcerpt;
    delete md.localTaxesExcerpt;
    al.localTaxesExcerpt = "4% of the gross proceeds";
    mb.localTaxes = "none";
    mb.localTaxesExcerpt = "x";
    const at = (row: TaxRate) => `rates[${data.rates.indexOf(row)}]`;
    expect(validateTaxRates(data)).toEqual([
      `${at(mb)}.localTaxes: set on a row that is not a US state`,
      `${at(al)}.localTaxesExcerpt: required with "added" or "none", and only then`,
      `${at(md)}.localTaxesExcerpt: required with "added" or "none", and only then`,
      `${at(tn)}.localTaxes: missing on a US state row`,
    ]);
  });

  it("rejects a cross-check against the row's own source, and an incomplete scheduled change", () => {
    const data = clone();
    const row = first(data);
    row.crossCheck = { source: "eu-youreurope", excerpt: "x" };
    row.scheduled = { date: "2027-1-1", excerpt: "", rate: "101" };
    expect(validateTaxRates(data)).toEqual([
      'rates[0].scheduled.date: not a "YYYY-MM-DD" date',
      "rates[0].scheduled.excerpt: missing",
      "rates[0].scheduled.rate: not a percent from 0 to 100",
      "rates[0].crossCheck.source: the row's own source",
    ]);
  });

  it("checks dates and country codes exactly", () => {
    expect(isDate("2024-02-29")).toBe(true);
    expect(isDate("2026-02-29")).toBe(false);
    expect(isCountryCode("GR")).toBe(true);
    expect(isCountryCode("EL")).toBe(false);
    expect(isCountryCode("gr")).toBe(false);
  });

  it.each(["EU", "EZ", "UN", "QO", "AC", "IC", "XK", "ZZ", "UK", "YU", "DD"])(
    "rejects %s, a grouping, reserved, user-assigned or withdrawn code ICU still names",
    (code) => {
      expect(isCountryCode(code)).toBe(false);
    },
  );

  it("accepts no more two-letter codes than ISO 3166-1 assigns (249), every country of the dataset among them", () => {
    const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    const codes = letters.flatMap((a) => letters.map((b) => a + b)).filter(isCountryCode);
    expect(codes.length).toBeLessThanOrEqual(249);
    for (const row of dataset.rates) expect(codes).toContain(row.country);
  });
});

describe("tax rates evidence trail", () => {
  it("has one evidence file per source, with the source's URL, and no orphan file", () => {
    expect([...evidence.keys()].sort()).toEqual(Object.keys(dataset.sources).sort());
    for (const [id, source] of Object.entries(dataset.sources)) {
      const { header, lines } = evidenceOf(id);
      expect(header.url, id).toBe(source.url);
      expect(header.method === "tedb-soap", id).toBe(source.method === "service");
      expect(isDate(header.retrieved), `${id} retrieved`).toBe(true);
      expect(header.sha256, `${id} sha256`).toMatch(/^[0-9a-f]{64}$/);
      expect(lines.length, `${id} lines`).toBeGreaterThan(0);
    }
  });

  // Captured files keep only matching lines by construction; lines copied from a browser are
  // checked here, so each kept line matches a pattern and each pattern keeps a line.
  it.each([...evidence].filter(([, file]) => file.header.method === "browser"))(
    "%s: browser lines and keep patterns match each other",
    (_, file) => {
      for (const line of file.lines)
        expect(
          file.keep.some((rx) => rx.test(line)),
          line,
        ).toBe(true);
      for (const rx of file.keep)
        expect(
          file.lines.some((line) => rx.test(line)),
          String(rx),
        ).toBe(true);
    },
  );

  // The dataset's core rule: every number traces to a line read from its official source.
  it.each(
    dataset.rates.map(
      (row) =>
        [`${row.subdivision ?? row.country} ${row.tax} ${row.rateType} ${row.rate}`, row] as const,
    ),
  )(
    "%s: excerpt is in its source's evidence, states the rate and was read on the checked date",
    (_, row) => {
      const source = evidenceOf(row.source);
      expect(row.checked).toBe(source.header.retrieved);
      expect(evidenceText(source)).toContain(collapse(row.excerpt));
      expect(statesRate(row.excerpt, row.rate)).toBe(true);
      if (row.crossCheck !== undefined) {
        expect(evidenceText(evidenceOf(row.crossCheck.source))).toContain(
          collapse(row.crossCheck.excerpt),
        );
        expect(statesRate(row.crossCheck.excerpt, row.rate)).toBe(true);
      }
      if (row.localTaxesExcerpt !== undefined)
        expect(evidenceText(source)).toContain(collapse(row.localTaxesExcerpt));
      if (row.scheduled !== undefined)
        expect(statesRate(row.scheduled.excerpt, row.scheduled.rate)).toBe(true);
      for (const dated of [row.effective, row.scheduled])
        if (dated !== undefined) {
          expect(evidenceText(source)).toContain(collapse(dated.excerpt));
          expect(dated.excerpt).toContain(dated.date.slice(0, 4));
        }
    },
  );

  // statesRate only finds the figure somewhere in the excerpt. An EU row's excerpt is a whole row of
  // the Your Europe table, so the rate must also sit in its rate type's column, and the TEDB line
  // must carry the matching rate type.
  const COLUMNS: Readonly<Record<string, number>> = { standard: 2, "super-reduced": 4, parking: 5 };
  const TEDB_TYPES: Readonly<Record<string, string>> = {
    standard: "DEFAULT",
    "super-reduced": "SUPER_REDUCED_RATE",
    parking: "PARKING_RATE",
  };
  const kind = (rateType: string) => (rateType.startsWith("reduced-") ? "reduced" : rateType);
  /** The figures of a rate type's column in a Your Europe row: Standard | Reduced (split on `/`) | Super reduced | Parking. */
  function yourEuropeColumn(excerpt: string, rateType: string): string[] {
    const cells = excerpt.split("|").map((cell) => cell.trim());
    const column = kind(rateType) === "reduced" ? 3 : COLUMNS[rateType];
    if (column === undefined) throw new Error(`no Your Europe column for ${rateType}`);
    return (cells[column] ?? "").split("/").map((cell) => cell.trim());
  }
  const euRows = dataset.rates.filter((row) => row.source === "eu-youreurope");

  it.each(euRows.map((row) => [`${row.country} ${row.rateType} ${row.rate}`, row] as const))(
    "%s: the rate is in its type's column and TEDB files it under that type",
    (_, row) => {
      expect(yourEuropeColumn(row.excerpt, row.rateType)).toContain(row.rate);
      const type = kind(row.rateType) === "reduced" ? "REDUCED_RATE" : TEDB_TYPES[row.rateType];
      expect(row.crossCheck?.excerpt).toContain(`<rate><type>${type}</type>`);
    },
  );

  it("rejects an EU rate read from another column", () => {
    const excerpt = "AT | Austria | 20 | 10 / 13 | - | 13 |";
    expect(yourEuropeColumn(excerpt, "reduced-2")).toContain("13");
    expect(yourEuropeColumn(excerpt, "standard")).not.toContain("13");
    expect(yourEuropeColumn("LU | Luxembourg | 17 | 8 | 3 | 14 |", "super-reduced")).toEqual(["3"]);
    expect(yourEuropeColumn("LU | Luxembourg | 17 | 8 | 3 | 14 |", "parking")).not.toContain("3");
  });

  it("fails a row whose excerpt is not in the evidence or does not state its rate", () => {
    const row = { ...first(dataset), excerpt: "AT | Austria | 21 | 10 / 13 | - | 13 |" };
    expect(evidenceText(evidenceOf(row.source))).not.toContain(row.excerpt);
    expect(statesRate("Normal rate | 25 % |", "2.5")).toBe(false);
  });

  it("parses the header and refuses a file without one", () => {
    expect(() => parseEvidence("url: https://example.org\nmethod: page\n")).toThrow('"---"');
    expect(() => parseEvidence("method: page\n---\nx\n")).toThrow("no url");
    expect(() => parseEvidence("url: https://a.b\nmethod: pdf\n---\nx\n")).toThrow("method");
    expect(parseEvidence("url: https://a.b\nmethod: browser\n---\nx\n").header.method).toBe(
      "browser",
    );
    const parsed = parseEvidence(
      "# note\r\nurl: https://a.b\r\nmethod: page\r\nkeep: ^A\r\nbytes: 12\r\n---\r\nA 5%\r\n",
    );
    expect(parsed.header).toEqual({ url: "https://a.b", method: "page", bytes: 12 });
    expect(parsed.keep.map(String)).toEqual(["/^A/u"]);
    expect(parsed.lines).toEqual(["A 5%"]);
  });
});

describe("statesRate", () => {
  it.each([
    ["Standard rate | 20% |", "20"],
    ["<value>20.0</value>", "20"],
    ["Normal rate: 8,1 %", "8.1"],
    ["Total | 8.0％ | 10.0％ |", "10"],
    ["25.5 | 10 / 13.5", "13.5"],
    ["is a six per cent sales tax", "6"],
    ["at a rate of 9.975%", "9.975"],
  ])("finds the rate in %j (%s)", (text, rate) => {
    expect(statesRate(text, rate)).toBe(true);
  });

  it.each([
    ["Standard rate | 120% |", "20"],
    ["20.5%", "20"],
    ["8,15 %", "8.1"],
    ["1.05", "5"],
    ["sixty per cent", "6"],
  ])("does not take %j for %s", (text, rate) => {
    expect(statesRate(text, rate)).toBe(false);
  });
});

describe("tax rates arithmetic", () => {
  it("turns a rate into an exact decimal fraction", () => {
    expect(rateFraction("20")).toEqual({ numerator: 20, denominator: 100 });
    expect(rateFraction("25.5")).toEqual({ numerator: 255, denominator: 1000 });
    expect(rateFraction("9.975")).toEqual({ numerator: 9975, denominator: 100000 });
    expect(rateFraction("0")).toEqual({ numerator: 0, denominator: 100 });
    expect(() => rateFraction("7.50")).toThrow("Not a rate");
  });

  it("compares rates exactly", () => {
    expect(compareRates("13.5", "13")).toBeGreaterThan(0);
    expect(compareRates("2.1", "2.1")).toBe(0);
    expect(compareRates("5.5", "10")).toBeLessThan(0);
  });
});

describe("tax rates coverage", () => {
  const countries = (rows: TaxRate[]) => [...new Set(rows.map((row) => row.country))].sort();
  const EU =
    "AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(" ");

  it("has the standard rate of all 27 EU member states, each cross-checked against TEDB", () => {
    const eu = dataset.rates.filter((row) => row.source === "eu-youreurope");
    expect(countries(eu)).toEqual(EU);
    expect(eu.every((row) => row.crossCheck?.source === "eu-tedb")).toBe(true);
  });

  it("covers every country, province and state whose official source could be read", () => {
    expect(countries(dataset.rates)).toEqual(
      [...EU, "AE", "AU", "BH", "CA", "CH", "GB", "IS", "JP", "NO", "NZ", "OM", "SG", "US"].sort(),
    );
    const subdivisions = (country: string) =>
      dataset.rates
        .filter((row) => row.country === country && row.level !== "national")
        .map((row) => row.subdivision)
        .sort();
    expect(subdivisions("CA")).toEqual([
      "CA-MB",
      "CA-NB",
      "CA-NL",
      "CA-NS",
      "CA-ON",
      "CA-PE",
      "CA-SK",
    ]);
    // The states whose revenue department page could be read when the data was captured.
    expect(subdivisions("US")).toEqual(
      "AL CA DC IA MD ME MI NC ND NJ NV OH PA SC SD TN".split(" ").map((state) => `US-${state}`),
    );
    expect(dataset.rates).toHaveLength(127);
  });

  it("keeps rates the two EU sources disagree on, and territories, out (Excluded)", () => {
    const has = (country: string, rateType: string) =>
      dataset.rates.some((row) => row.country === country && row.rateType === rateType);
    expect(has("AT", "super-reduced")).toBe(false); // TEDB 4.9 % from 2026-07-01; not in Your Europe
    expect(has("AT", "parking")).toBe(false); // Your Europe 13 % parking; TEDB lists 13 % as reduced only
    expect(has("CZ", "zero") || has("DK", "zero")).toBe(false); // Your Europe only
    expect(dataset.rates.some((row) => row.country === "EE" && row.rate === "13")).toBe(false); // TEDB only
    expect(dataset.rates.some((row) => row.country === "GR" && row.rate === "17")).toBe(false); // TEDB: REGION
    expect(has("GR", "parking")).toBe(false); // TEDB only
  });
});

describe("tax rates staleness (warning only)", () => {
  it("counts days since the rates were checked", () => {
    expect(checkedAgeDays({ checked: "2026-11-30" }, "2027-03-10")).toBe(100);
    const data = clone();
    data.rates = [first(data)];
    expect(staleSources(data, "2027-03-10")).toEqual([]);
    expect(staleSources(data, "2027-03-11")).toEqual([
      `eu-youreurope: rates last checked 2026-11-30, more than ${TAX_RATES_MAX_AGE_DAYS} days ago: run pnpm data:tax-rates and re-check`,
    ]);
  });

  // Never fails a PR: an old check date is a reminder to run `pnpm data:tax-rates`.
  it("the repo dataset was checked recently (warning only)", () => {
    const stale = staleSources(dataset, new Date().toISOString().slice(0, 10));
    if (stale.length > 0) {
      console.warn(`Tax rates need a re-check:\n${stale.join("\n")}`);
      if (process.env["GITHUB_ACTIONS"] === "true")
        for (const line of stale) console.log(`::warning title=Tax rates re-check due::${line}`);
    }
    expect(Array.isArray(stale)).toBe(true);
  });
});
