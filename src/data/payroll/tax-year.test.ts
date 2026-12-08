import { describe, expect, it } from "vitest";
import { endedTaxYear, type PayrollRulesBase } from "./schema";

// Every country's rules file in this folder, so a new country is checked without editing this test.
const files = import.meta.glob<PayrollRulesBase>("./*.json", { eager: true, import: "default" });
const rules = Object.values(files);

/** The day after `date` ("YYYY-MM-DD"). */
const nextDay = (date: string): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

describe("payroll rules tax year", () => {
  it("finds every country's rules file", () => {
    expect(rules.map((data) => data.country)).toEqual(expect.arrayContaining(["AU", "GB"]));
  });

  it("reports nothing up to the last day of the tax year", () => {
    const gb = rules.find((data) => data.country === "GB");
    if (gb === undefined) throw new Error("no gb.json");
    expect(endedTaxYear(gb, "2026-04-06")).toBeNull();
    expect(endedTaxYear(gb, "2027-04-05")).toBeNull();
  });

  it("reports the tax year from the day after it ends", () => {
    const gb = rules.find((data) => data.country === "GB");
    if (gb === undefined) throw new Error("no gb.json");
    expect(endedTaxYear(gb, "2027-04-06")).toBe(
      "GB: tax year 2026 to 2027 ended 2027-04-05: update the rules for the new tax year (pnpm data:payroll)",
    );
    expect(endedTaxYear(gb, "2028-01-01")).not.toBeNull();
  });

  it.each(rules.map((data) => [data.country, data] as const))(
    "%s: current on its last day, ended the day after",
    (_, data) => {
      expect(endedTaxYear(data, data.taxYear.to)).toBeNull();
      expect(endedTaxYear(data, nextDay(data.taxYear.to))).not.toBeNull();
    },
  );

  // Hard only on request, never on an ordinary PR: PAYROLL_FRESHNESS=hard, or
  // `pnpm check:payroll-fresh` (Vitest mode "payroll-fresh"), which the daily payroll-fresh
  // workflow runs. Otherwise a warning, plus a GitHub Actions annotation when it runs there.
  const hard =
    process.env["PAYROLL_FRESHNESS"] === "hard" || import.meta.env.MODE === "payroll-fresh";
  it(`no rules file's tax year has ended today${hard ? " (hard check)" : " (warning only)"}`, () => {
    const today = new Date().toISOString().slice(0, 10);
    const ended = rules.flatMap((data) => endedTaxYear(data, today) ?? []);
    if (hard) expect(ended).toEqual([]);
    else if (ended.length > 0) {
      console.warn(`Payroll rules for an ended tax year:\n${ended.join("\n")}`);
      if (process.env["GITHUB_ACTIONS"] === "true")
        for (const line of ended) console.log(`::warning title=Payroll tax year ended::${line}`);
    }
  });
});
