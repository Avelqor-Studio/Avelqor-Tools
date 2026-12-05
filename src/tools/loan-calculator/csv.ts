// The loan schedule as CSV: the shared RFC 4180 writer, the engine's rows, ISO dates.
import { csvText, type LoanRow, toFixedMinor } from "../../lib/finance";

/** Schedule columns in file order. */
export const CSV_COLUMNS = [
  "period",
  "date",
  "payment",
  "principal",
  "interest",
  "extra",
  "balance",
] as const satisfies readonly (keyof LoanRow)[];

export type CsvColumn = (typeof CSV_COLUMNS)[number];

/** The columns without the extra payment, for loans that take none (car and personal loans). */
export const CSV_COLUMNS_NO_EXTRA = CSV_COLUMNS.filter((column) => column !== "extra");

/**
 * A schedule as CSV (CRLF line ends): a header row with the given labels, then one row per
 * payment with amounts rounded to `fractionDigits`, "." as decimal separator, no currency
 * symbols and dates as `YYYY-MM-DD` in every page locale, so the file stays machine-readable (the
 * Arabic page shows month names; its CSV does not). `columns` picks and orders the columns
 * (all by default).
 */
export function loanCsv(
  rows: readonly LoanRow[],
  headers: Readonly<Record<CsvColumn, string>>,
  fractionDigits: number,
  columns: readonly CsvColumn[] = CSV_COLUMNS,
): string {
  return csvText([
    columns.map((column) => headers[column]),
    ...rows.map((row) =>
      columns.map((column) => {
        if (column === "period") return String(row.period);
        if (column === "date") return row.date;
        return toFixedMinor(row[column], fractionDigits);
      }),
    ),
  ]);
}
