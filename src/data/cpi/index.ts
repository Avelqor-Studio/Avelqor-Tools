// Public entry point of the CPI dataset. Import it only from code that runs after the
// page has loaded: the dynamic import keeps `cpi.json` in a chunk of its own, out of every page's
// initial JS. Types and helpers: `schema.ts`.
import type { CpiDataset } from "./schema.ts";

export { cpiValue } from "./schema.ts";

/**
 * Loads the dataset on demand. Each currency has its own last month (`source.lastPeriod`): the
 * agencies publish on different days and one may be late, so a caller must handle series that
 * end in different months and show each currency's own "data through" month.
 */
export async function loadCpiDataset(): Promise<CpiDataset> {
  const module = await import("./cpi.json");
  return module.default as CpiDataset;
}
