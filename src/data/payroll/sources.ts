// Each source of a country's payroll rules, in the rules' order, with the day it was read (its
// oldest row): what a take-home pay page lists under its result and in its Sources section. Build
// only: the island gets the list from the page, never from the rules.
import { type PayrollRulesBase, sourcedRows } from "./schema";

export interface PayrollSourceRow {
  readonly id: string;
  readonly authority: string;
  readonly title: string;
  readonly url: string;
  /** The day the source was read, "YYYY-MM-DD". */
  readonly checked: string;
}

export function payrollSources(data: PayrollRulesBase): PayrollSourceRow[] {
  const checked = new Map<string, string>();
  for (const { row } of [{ row: data.taxYear }, ...sourcedRows(data)])
    for (const { source } of [row, ...(row.crossCheck ? [row.crossCheck] : [])]) {
      const seen = checked.get(source);
      if (seen === undefined || row.checked < seen) checked.set(source, row.checked);
    }
  return Object.entries(data.sources).map(([id, source]) => {
    const date = checked.get(id);
    if (date === undefined) throw new Error(`${data.country} payroll rules: "${id}" is not used`);
    return { id, authority: source.authority, title: source.title, url: source.url, checked: date };
  });
}
