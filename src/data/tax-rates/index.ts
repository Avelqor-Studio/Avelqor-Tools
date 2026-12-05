// Public entry point of the VAT, GST and sales tax rates dataset. Import it only from code
// that runs after the page has loaded, or on the server: the dynamic import keeps `rates.json` in
// a chunk of its own, out of every page's initial JS. Types and the validator:
// `schema.ts`; the rate helpers: `rate.ts`.
import type { TaxRatesDataset } from "./schema.ts";

// From rate.ts, not schema.ts: a page that imports it must not load the validator.
export { rateFraction } from "./rate.ts";

/**
 * Loads the dataset on demand. Every row carries its own source and "rates checked" date, which a
 * page shows next to the rate.
 */
export async function loadTaxRates(): Promise<TaxRatesDataset> {
  const module = await import("./rates.json");
  return module.default as TaxRatesDataset;
}
