import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { collapse, evidenceText, parseEvidence, statesRate } from "../tax-rates/evidence";
import rules from "./gb.json";
import {
  checkedAgeDays,
  type Figure,
  PAYROLL_MAX_AGE_DAYS,
  sourcedRows,
  staleSources,
  type UkPayrollRules,
  validateUkPayrollRules,
} from "./schema";

const gb = rules as UkPayrollRules;
const clone = (): UkPayrollRules => structuredClone(gb);
/** A mutable view of a clone, for the rejection tests. */
const loose = (data: UkPayrollRules) => data as unknown as Record<string, any>;

const EVIDENCE_DIR = new URL("./evidence/", import.meta.url);
const evidence = new Map(
  readdirSync(EVIDENCE_DIR)
    // The UK's sources only: another country's evidence is in the same folder.
    .filter((name) => name.startsWith("gb-") && name.endsWith(".txt"))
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

/** Whether `text` states the amount `value` in pounds: "12570" as "£12,570", not inside "£112,570". */
function statesMoney(text: string, value: string): boolean {
  const [whole = "", decimals = ""] = value.split(".");
  const grouped = Number(whole).toLocaleString("en-GB");
  const fraction = decimals === "" ? "(?:\\.00)?" : `\\.${decimals.padEnd(2, "0")}`;
  // Grouping commas need no escape; under the `u` flag "\," would be an invalid escape.
  return new RegExp(`£${grouped}${fraction}(?![\\d]|[.,]\\d)`, "u").test(text);
}

const states = (figure: Pick<Figure, "unit" | "value">, text: string) =>
  figure.unit === "money" ? statesMoney(text, figure.value) : statesRate(text, figure.value);

const rows = sourcedRows(gb);

describe("UK payroll rules schema", () => {
  it("is valid", () => {
    expect(validateUkPayrollRules(gb)).toEqual([]);
  });

  it("rejects a rule row without a source, a checked date, dates or an excerpt", () => {
    const data = clone();
    const row = loose(data)["nationalInsurance"]["mainRate"];
    delete row.source;
    delete row.checked;
    delete row.from;
    row.excerpt = " ";
    expect(validateUkPayrollRules(data)).toEqual([
      "nationalInsurance.mainRate.source: missing",
      'nationalInsurance.mainRate.checked: not a "YYYY-MM-DD" date',
      'nationalInsurance.mainRate.from: not a "YYYY-MM-DD" date',
      "nationalInsurance.mainRate.excerpt: missing",
    ]);
  });

  it("rejects an unknown source, a date after lastUpdated and dates outside the tax year", () => {
    const data = clone();
    const tax = loose(data)["incomeTax"];
    tax.taper.above.source = "xx-unknown";
    tax.taper.lose.checked = "2099-01-01";
    tax.taper.per.to = "2027-04-06";
    expect(validateUkPayrollRules(data)).toEqual([
      'incomeTax.taper.above.source: "xx-unknown" is not in sources',
      "incomeTax.taper.lose.checked: after lastUpdated",
      "incomeTax.taper.per: dates outside the tax year",
    ]);
  });

  it("rejects a figure that is not a number in its unit, and a rule with no name", () => {
    const data = clone();
    const studentLoans = loose(data)["studentLoans"];
    studentLoans.plans[0].threshold.value = "26,900";
    studentLoans.plans[0].rate.unit = "percent";
    studentLoans.plans[0].rate.value = "9.0";
    studentLoans.rounding.rule = "";
    expect(validateUkPayrollRules(data)).toEqual([
      "studentLoans.plans[0].threshold.value: not an amount",
      "studentLoans.plans[0].rate.value: not a percent from 0 to 100",
      "studentLoans.rounding: neither a value nor a rule",
    ]);
  });

  it("rejects bands that do not rise, a top band with a limit and a missing region", () => {
    const data = clone();
    const regions = loose(data)["incomeTax"]["regions"];
    regions[1].bands[2].upTo.value = "3000";
    regions[0].bands[2].upTo = structuredClone(regions[0].bands[1].upTo);
    regions.pop();
    const issues = validateUkPayrollRules(data);
    expect(issues).toContain("incomeTax.regions: not england-ni, scotland, wales in order");
    expect(issues).toContain("incomeTax.regions.1.bands[2]: limit not above the band below");
    expect(issues).toContain("incomeTax.regions.0.bands[2]: the top band has a limit");
  });

  it("rejects a cross-check against the row's own source", () => {
    const data = clone();
    loose(data)["nationalInsurance"]["mainRate"].crossCheck.source = "gb-employer-rates";
    expect(validateUkPayrollRules(data)).toEqual([
      "nationalInsurance.mainRate.crossCheck.source: the row's own source",
    ]);
  });
});

describe("UK payroll rules evidence trail", () => {
  it("has one evidence file per source, with the source's URL, and no orphan file", () => {
    expect([...evidence.keys()].sort()).toEqual(Object.keys(gb.sources).sort());
    for (const [id, source] of Object.entries(gb.sources)) {
      const { header, lines } = evidenceOf(id);
      expect(header.url, id).toBe(source.url);
      expect(header.retrieved, `${id} retrieved`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(header.sha256, `${id} sha256`).toMatch(/^[0-9a-f]{64}$/);
      expect(lines.length, `${id} lines`).toBeGreaterThan(0);
    }
  });

  it("every source is used by a row", () => {
    const used = new Set(
      [gb.taxYear, ...rows.map(({ row }) => row)].flatMap((row) => [
        row.source,
        ...(row.crossCheck ? [row.crossCheck.source] : []),
      ]),
    );
    expect([...used].sort()).toEqual(Object.keys(gb.sources).sort());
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
        // A rate's cross-check states the same rate; an amount's is checked below where the
        // other page writes it differently (taxable income with the allowance added back).
        if ("value" in row && (row as Figure).unit === "percent")
          expect(statesRate(row.crossCheck.excerpt, (row as Figure).value)).toBe(true);
      }
    },
  );

  it("states the tax year's first and last day in two official pages", () => {
    const { taxYear } = gb;
    const day = (date: string) =>
      new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
    for (const [source, excerpt] of [
      [taxYear.source, taxYear.excerpt],
      [taxYear.crossCheck?.source ?? "", taxYear.crossCheck?.excerpt ?? ""],
    ] as const) {
      expect(evidenceText(evidenceOf(source))).toContain(collapse(excerpt));
      expect(excerpt).toContain(`from ${day(taxYear.from)} to ${day(taxYear.to)}`);
    }
    expect(taxYear.checked).toBe(evidenceOf(taxYear.source).header.retrieved);
    for (const { row } of rows) {
      expect(row.from).toBe(taxYear.from);
      expect(row.to).toBe(taxYear.to);
    }
  });
});

describe("UK payroll rules cross-checks", () => {
  // HMRC's employer table gives each band on taxable income (above the allowance); the public
  // GOV.UK pages give the same band on income with the standard allowance added back. Both must
  // agree: the public page's "£A to £B" is the allowance plus the band's lower and upper limits.
  const span = (excerpt: string) => {
    const match = /£([\d,]+) to £([\d,]+)/.exec(excerpt);
    if (!match) return undefined;
    return [Number(match[1]?.replaceAll(",", "")), Number(match[2]?.replaceAll(",", ""))];
  };

  const { above, lose, per } = gb.incomeTax.taper;
  /** The income at which the taper has taken the whole standard allowance away. */
  const zeroAt =
    Number(above.value) +
    (Number(gb.incomeTax.regions[0]?.personalAllowance.value) / Number(lose.value)) *
      Number(per.value);

  it.each(gb.incomeTax.regions.map((region) => [region.id, region] as const))(
    "%s: each band's limits agree with the region's public GOV.UK page",
    (_, region) => {
      const allowance = Number(region.personalAllowance.value);
      let lower = 0;
      for (const band of region.bands) {
        const cross = band.rate.crossCheck?.excerpt ?? "";
        if (band.upTo === undefined) {
          expect(cross).toContain(`over £${lower.toLocaleString("en-GB")}`);
          continue;
        }
        const upTo = Number(band.upTo.value);
        // A band that ends where the taper has taken the whole allowance away ends at the same
        // figure on both pages: there is no allowance left to add back.
        const end = upTo === zeroAt ? upTo : allowance + upTo;
        expect(span(cross)).toEqual([allowance + lower + 1, end]);
        lower = upTo;
      }
    },
  );

  it("the employer table's bands start one pound above the band below", () => {
    for (const region of gb.incomeTax.regions) {
      let lower = 0;
      for (const band of region.bands) {
        if (band.upTo === undefined) break;
        if (lower > 0)
          expect(band.rate.excerpt).toContain(`From £${(lower + 1).toLocaleString("en-GB")} to`);
        lower = Number(band.upTo.value);
      }
    }
  });

  it("reads category A's main and upper rates from their own columns", () => {
    const { mainRate, upperRate } = gb.nationalInsurance;
    const cells = mainRate.excerpt.split("|").map((cell) => cell.trim());
    expect(cells[0]).toBe("A");
    expect(cells[2]).toBe(`${mainRate.value}%`);
    expect(cells[3]).toBe(`${upperRate.value}%`);
  });

  it("the taper ends the allowance at the income the GOV.UK page names", () => {
    expect(evidenceText(evidenceOf("gb-income-tax-rates"))).toContain(
      `This means your allowance is zero if your income is £${zeroAt.toLocaleString("en-GB")} or above.`,
    );
  });
});

describe("statesMoney", () => {
  it.each([
    ["£12,570 per year", "12570"],
    ["Up to £3,967 |", "3967"],
    ["by £1 for every £2", "2"],
  ])("finds the amount in %j (%s)", (text, value) => {
    expect(statesMoney(text, value)).toBe(true);
  });

  it.each([
    ["£112,570", "12570"],
    ["£12,5700", "12570"],
    ["£12,570.50", "12570"],
    ["12,570", "12570"],
  ])("does not take %j for %s", (text, value) => {
    expect(statesMoney(text, value)).toBe(false);
  });
});

describe("UK payroll rules staleness (warning only)", () => {
  it("counts days since a source was checked", () => {
    expect(checkedAgeDays("2026-12-07", "2027-03-17")).toBe(100);
    expect(staleSources(gb, "2027-03-17")).toEqual([]);
    expect(staleSources(gb, "2027-03-18")[0]).toContain(
      `more than ${PAYROLL_MAX_AGE_DAYS} days ago: run pnpm data:payroll`,
    );
  });

  // Never fails a PR: an old check date is a reminder to run `pnpm data:payroll`.
  it("the repo rules were checked recently (warning only)", () => {
    const stale = staleSources(gb, new Date().toISOString().slice(0, 10));
    if (stale.length > 0) {
      console.warn(`UK payroll rules need a re-check:\n${stale.join("\n")}`);
      if (process.env["GITHUB_ACTIONS"] === "true")
        for (const line of stale)
          console.log(`::warning title=Payroll rules re-check due::${line}`);
    }
    expect(Array.isArray(stale)).toBe(true);
  });
});
