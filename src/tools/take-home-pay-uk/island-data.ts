// Build only: what the take-home pay page passes to its island (ToolIsland.astro), read from the UK
// payroll rules on the server: the tax year, each source with the day it was read, the
// relief-at-source rate, and the result for the defaults, so the server render shows the worked
// example's figures before the model loads in the browser.
import rules from "../../data/payroll/gb.json";
import { sourcedRows, type UkPayrollRules } from "../../data/payroll/schema";
import { calculate } from "../../lib/payroll/uk-loaded";
import { DEFAULTS, type TakeHomeData, type TakeHomeSource } from "./take-home-tool";

const ukRules = rules as UkPayrollRules;

/** Each source of the rules, in the rules' order, with the day it was read (its oldest row). */
export function rulesSources(data: UkPayrollRules): TakeHomeSource[] {
  const checked = new Map<string, string>();
  for (const { row } of [{ row: data.taxYear }, ...sourcedRows(data)])
    for (const { source } of [row, ...(row.crossCheck ? [row.crossCheck] : [])]) {
      const seen = checked.get(source);
      if (seen === undefined || row.checked < seen) checked.set(source, row.checked);
    }
  return Object.entries(data.sources).map(([id, source]) => {
    const date = checked.get(id);
    if (date === undefined) throw new Error(`UK payroll rules: source "${id}" is not used`);
    return { id, authority: source.authority, title: source.title, url: source.url, checked: date };
  });
}

export function islandData(): TakeHomeData {
  const { label, from, to } = ukRules.taxYear;
  return {
    taxYear: { label, from, to },
    sources: rulesSources(ukRules),
    reliefRate: ukRules.pension.reliefAtSourceRate.value,
    seed: { input: DEFAULTS, result: calculate(DEFAULTS) },
  };
}
