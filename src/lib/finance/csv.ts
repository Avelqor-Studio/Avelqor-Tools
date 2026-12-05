// CSV text for schedule exports (RFC 4180): quoting and CRLF line ends, shared by every finance
// tool. Callers format the cells; amounts go through `toFixedMinor`.

/** A cell, quoted when it holds a comma, quote or line break. */
export function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Rows of cells as CSV text, CRLF after every row including the last. */
export function csvText(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${row.map(csvField).join(",")}\r\n`).join("");
}
