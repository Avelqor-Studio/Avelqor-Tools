// Build only: what the VAT page passes to its island (ToolIsland.astro), from the tax rates dataset
// loaded with loadTaxRates() on the server: the default country's VAT rows and their source, so the
// server render shows the default result and the UK's rates with no download. The rest of the
// dataset loads in the browser after hydration.
import type { TaxRatesDataset } from "../../data/tax-rates/schema";
import { DEFAULTS, selectedRow, type VatRates, vatRates } from "./vat-tool";

export function islandData(dataset: TaxRatesDataset): VatRates {
  const seed = vatRates(dataset, DEFAULTS.country);
  if (!selectedRow(seed, DEFAULTS))
    throw new Error(
      `The tax rates dataset has no ${DEFAULTS.country} ${DEFAULTS.rateType} VAT rate`,
    );
  return seed;
}
