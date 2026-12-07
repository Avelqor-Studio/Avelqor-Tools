import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { collapse, evidenceText, parseEvidence, statesRate } from "../tax-rates/evidence";
import rules from "./au.json";
import { type AuPayrollRules, type AuRateRow, validateAuPayrollRules } from "./au-schema";
import { type Figure, sourcedRows, staleSources } from "./schema";

const au = rules as AuPayrollRules;
const clone = (): AuPayrollRules => structuredClone(au);
/** A mutable view of a clone, for the rejection tests. */
const loose = (data: AuPayrollRules) => data as unknown as Record<string, any>;

/** Evidence read only by the withholding cross-check (src/lib/payroll/au.test.ts), not by a row. */
const CROSS_CHECK_EVIDENCE = ["au-schedule-1-examples"] as const;

const EVIDENCE_DIR = new URL("./evidence/", import.meta.url);
const evidence = new Map(
  readdirSync(EVIDENCE_DIR)
    .filter((name) => name.startsWith("au-") && name.endsWith(".txt"))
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

/** Whether `text` states the amount `value` in dollars: "18200" as "$18,200", not in "$118,200". */
function statesDollars(text: string, value: string): boolean {
  const [whole = "", decimals = ""] = value.split(".");
  const grouped = Number(whole).toLocaleString("en-AU");
  const fraction = decimals === "" ? "(?:\\.00)?" : `\\.${decimals.padEnd(2, "0")}`;
  return new RegExp(`(?<![\\d,])\\$${grouped}${fraction}(?![\\d]|[.,]\\d)`, "u").test(text);
}

const states = (figure: Pick<Figure, "unit" | "value">, text: string) =>
  figure.unit === "money" ? statesDollars(text, figure.value) : statesRate(text, figure.value);

const rows = sourcedRows(au);
const num = (figure: Figure) => Number(figure.value);

describe("Australian payroll rules schema", () => {
  it("is valid", () => {
    expect(validateAuPayrollRules(au)).toEqual([]);
  });

  it("rejects a row without a source, a checked date, dates or an excerpt", () => {
    const data = clone();
    const row = loose(data)["medicareLevy"]["rate"];
    delete row.source;
    delete row.checked;
    delete row.to;
    row.excerpt = "";
    expect(validateAuPayrollRules(data)).toEqual([
      "medicareLevy.rate.source: missing",
      'medicareLevy.rate.checked: not a "YYYY-MM-DD" date',
      'medicareLevy.rate.to: not a "YYYY-MM-DD" date',
      "medicareLevy.rate.excerpt: missing",
    ]);
  });

  it("rejects dates outside the income year and a figure in the wrong unit", () => {
    const data = clone();
    const tax = loose(data)["incomeTax"];
    tax.taxFreeThreshold.from = "2026-06-30";
    tax.rows[1].rate.unit = "money";
    expect(validateAuPayrollRules(data)).toEqual([
      "incomeTax.taxFreeThreshold: dates outside the tax year",
      "incomeTax.rows.1.rate: not percent",
    ]);
  });

  it("rejects rows that do not rise, a missing rule and the wrong country", () => {
    const data = clone();
    const loans = loose(data)["studyLoans"];
    loans.rows[1].over.value = "60000";
    delete loose(data)["payPeriods"]["fortnight"];
    loose(data)["currency"] = "USD";
    expect(validateAuPayrollRules(data)).toEqual([
      'currency: not "AUD"',
      "studyLoans.rows.1: threshold not above the row before",
      "payPeriods.fortnight: missing",
    ]);
  });
});

describe("Australian payroll rules evidence trail", () => {
  it("has one evidence file per source, with the source's URL, and no orphan file", () => {
    expect([...evidence.keys()].sort()).toEqual(
      [...Object.keys(au.sources), ...CROSS_CHECK_EVIDENCE].sort(),
    );
    for (const [id, source] of Object.entries(au.sources)) {
      const { header, lines } = evidenceOf(id);
      expect(header.url, id).toBe(source.url);
      expect(header.finalUrl, `${id} was not redirected`).toBe(source.url);
      expect(header.retrieved, `${id} retrieved`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(header.sha256, `${id} sha256`).toMatch(/^[0-9a-f]{64}$/);
      expect(lines.length, `${id} lines`).toBeGreaterThan(0);
    }
  });

  it("every source is used by a row", () => {
    const used = new Set(
      [au.taxYear, ...rows.map(({ row }) => row)].flatMap((row) => [
        row.source,
        ...(row.crossCheck ? [row.crossCheck.source] : []),
      ]),
    );
    expect([...used].sort()).toEqual(Object.keys(au.sources).sort());
  });

  // The core rule: every number and rule traces to lines read from its official source.
  it.each(rows.map(({ path, row }) => [path, row] as const))(
    "%s: the excerpt is in its source's evidence, read on the checked date, and states the value",
    (_, row) => {
      const source = evidenceOf(row.source);
      expect(row.checked).toBe(source.header.retrieved);
      expect(evidenceText(source)).toContain(collapse(row.excerpt));
      if ("value" in row) expect(states(row as Figure, row.excerpt)).toBe(true);
      if (row.crossCheck !== undefined) {
        const cross = evidenceOf(row.crossCheck.source);
        expect(evidenceText(cross)).toContain(collapse(row.crossCheck.excerpt));
        if ("value" in row) expect(states(row as Figure, row.crossCheck.excerpt)).toBe(true);
      }
    },
  );

  it("every row applies to the whole income year, which two official pages state", () => {
    const { taxYear } = au;
    expect(taxYear.label).toBe("2026–27");
    expect(taxYear.excerpt).toContain(`apply to the ${taxYear.label} income year`);
    expect(taxYear.excerpt).toContain("from 1 July 2026");
    expect(taxYear.crossCheck?.excerpt).toContain("1 July 2026 – 30 June 2027");
    expect([taxYear.from, taxYear.to]).toEqual(["2026-07-01", "2027-06-30"]);
    expect(evidenceText(evidenceOf(taxYear.source))).toContain(collapse(taxYear.excerpt));
    expect(taxYear.checked).toBe(evidenceOf(taxYear.source).header.retrieved);
    for (const { row } of rows) expect([row.from, row.to]).toEqual([taxYear.from, taxYear.to]);
  });
});

describe("Australian payroll rules read as the ATO writes them", () => {
  /** "$4,020 plus 30c for each $1 over $45,000": each figure of a row in its own place. */
  const rowText = (row: AuRateRow) =>
    `${row.base ? `$${num(row.base).toLocaleString("en-AU")} plus ` : ""}${row.rate.value}c for each $1 over $${num(row.over).toLocaleString("en-AU")}`;

  it("each resident tax row and study loan row states its base, rate and threshold together", () => {
    for (const row of [...au.incomeTax.rows, ...au.studyLoans.rows])
      expect(row.rate.excerpt).toContain(rowText(row));
  });

  it("the income tax rows are those of the 2026–27 table", () => {
    expect(au.incomeTax.taxFreeThreshold.excerpt).toContain(
      `Resident tax rates ${au.taxYear.label}`,
    );
    expect(au.studyLoans.threshold.excerpt).toContain(`Table 1: ${au.taxYear.label} repayment`);
    expect(au.medicareLevy.rate.excerpt).toContain(au.incomeTax.rows.at(-1)?.rate.excerpt);
  });

  it("each resident tax row's base is the tax of the rows below it", () => {
    let lower = num(au.incomeTax.taxFreeThreshold);
    let rate = 0;
    let tax = 0;
    for (const row of au.incomeTax.rows) {
      tax += (rate / 100) * (num(row.over) - lower);
      expect(row.base ? num(row.base) : 0).toBeCloseTo(tax, 6);
      lower = num(row.over);
      rate = num(row.rate);
    }
    expect(num(au.incomeTax.rows[0]?.over ?? au.incomeTax.taxFreeThreshold)).toBe(
      num(au.incomeTax.taxFreeThreshold),
    );
  });

  // The ATO writes the second row's base in whole dollars: the first row's repayment at its top
  // is $9,028.35, the base is $9,028. The model applies the table as written.
  it("the study loan base is the first row's repayment at its top, in whole dollars", () => {
    const [first, second] = au.studyLoans.rows;
    if (!first || !second?.base) throw new Error("two rows expected");
    const atTop = (num(first.rate) / 100) * (num(second.over) - num(first.over));
    expect(atTop).toBeCloseTo(9028.35, 6);
    expect(num(second.base)).toBe(Math.floor(atTop));
  });

  it("the offset's rows start where the one before stops and it ends at the stated income", () => {
    const { maximum, fullUpTo, rows: steps, endsAt } = au.lowIncomeTaxOffset;
    const [first, second] = steps;
    if (!first?.base || !second?.base) throw new Error("two rows expected");
    expect(num(first.base)).toBe(num(maximum));
    expect(num(first.over)).toBe(num(fullUpTo));
    expect(first.rate.excerpt).toContain(
      `$${first.base.value} minus ${first.rate.value} cents for every $1 above $37,500`,
    );
    // $700 less 5 cents a dollar over $37,500 is $325 at $45,000.
    expect(num(first.base) - (num(first.rate) / 100) * (num(second.over) - num(first.over))).toBe(
      num(second.base),
    );
    // $325 less 1.5 cents a dollar over $45,000 reaches nothing at $66,667 (to the cent).
    const atEnd = num(second.base) - (num(second.rate) / 100) * (num(endsAt) - num(second.over));
    expect(Math.abs(atEnd)).toBeLessThan(0.01);
  });

  // While this holds, the model shows the full levy and the page says why. When the ATO publishes
  // the income year's thresholds, a new capture changes this line and the test fails: model the
  // reduction then.
  it("the low-income reduction page covers another year than the income year", () => {
    const { lowIncomeReduction } = au.medicareLevy;
    expect(lowIncomeReduction.rule).toBe("not-applied");
    const year = /^In (\d{4}–\d{2}),/.exec(lowIncomeReduction.excerpt)?.[1];
    expect(year).toBeDefined();
    expect(year).not.toBe(au.taxYear.label);
  });

  it("the super guarantee rate row is the income year's, and the cap is the 2026–27 row", () => {
    expect(au.superGuarantee.rate.excerpt).toContain("1 July 2026 – 30 June 2027 | 12.00 |");
    expect(au.superGuarantee.maximumContributionBase.excerpt).toContain(
      `${au.taxYear.label} | $270,830 |`,
    );
    expect(au.salarySacrifice.concessionalCap.excerpt).toContain(
      `${au.taxYear.label} | n/a | All ages | $32,500 |`,
    );
  });
});

describe("statesDollars", () => {
  it.each([
    ["0 – $18,200 | Nil |", "18200"],
    ["$4,020 plus 30c", "4020"],
    ["the maximum offset of $700", "700"],
  ])("finds the amount in %j (%s)", (text, value) => {
    expect(statesDollars(text, value)).toBe(true);
  });

  it.each([
    ["$118,200", "18200"],
    ["$18,2000", "18200"],
    ["$18,200.50", "18200"],
    ["18,200", "18200"],
  ])("does not take %j for %s", (text, value) => {
    expect(statesDollars(text, value)).toBe(false);
  });
});

describe("Australian payroll rules staleness (warning only)", () => {
  it("warns once a source is more than a quarter old", () => {
    expect(staleSources(au, "2027-03-17")).toEqual([]);
    expect(staleSources(au, "2027-03-18").length).toBeGreaterThan(0);
  });

  // Never fails a PR: an old check date is a reminder to run `pnpm data:payroll`.
  it("the repo rules were checked recently (warning only)", () => {
    const stale = staleSources(au, new Date().toISOString().slice(0, 10));
    if (stale.length > 0) {
      console.warn(`Australian payroll rules need a re-check:\n${stale.join("\n")}`);
      if (process.env["GITHUB_ACTIONS"] === "true")
        for (const line of stale)
          console.log(`::warning title=Payroll rules re-check due::${line}`);
    }
    expect(Array.isArray(stale)).toBe(true);
  });
});
