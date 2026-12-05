import { csvText, toFixedMinor } from "../../lib/finance";
import type { ScheduleRow } from "../../lib/finance/compound";

// The compound interest calculator's logic: the engine lives in src/lib/finance/compound.ts,
// shared with the investment, retirement and savings goal calculators; this module keeps the
// calculator's own CSV export. Pure: no DOM and no I/O.

export {
  COMPOUNDING,
  type Compounding,
  calculate,
  type Input,
  type Issue,
  NUMBER_RULES,
  type Result,
  type ScheduleRow,
  TIMINGS,
  validate,
} from "../../lib/finance/compound";

// --- Display and export ---------------------------------------------------------------------

/** Schedule CSV columns in file order. */
export const CSV_COLUMNS = [
  "period",
  "contributions",
  "interest",
  "cumulativeContributions",
  "cumulativeInterest",
  "endBalance",
] as const satisfies readonly (keyof ScheduleRow)[];

/**
 * A schedule as CSV (RFC 4180, CRLF line ends): a header row with the given labels, then one
 * row per period with amounts rounded to `fractionDigits`, "." as decimal separator and no
 * currency symbols.
 */
export function scheduleCsv(
  rows: readonly ScheduleRow[],
  headers: Readonly<Record<(typeof CSV_COLUMNS)[number], string>>,
  fractionDigits: number,
): string {
  return csvText([
    CSV_COLUMNS.map((column) => headers[column]),
    ...rows.map((row) =>
      CSV_COLUMNS.map((column) =>
        column === "period" ? String(row.period) : toFixedMinor(row[column], fractionDigits),
      ),
    ),
  ]);
}
