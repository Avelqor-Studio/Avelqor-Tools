// Build only: what the VAT page passes to its island (Page.astro), from the tax rates dataset
// loaded with loadTaxRates() on the server: the default country's VAT rows and their source, so the
// server render shows the default result and that country's rates with no download, and on a page
// in another locale the translations of the dataset's text. The rest of the dataset loads in the
// browser after hydration.
import type { TaxRatesDataset } from "../../data/tax-rates/schema";
import type { Locale } from "../../i18n";
import { datasetTextOf } from "./dataset-text";
import {
  type DatasetText,
  DEFAULTS,
  defaultCountry,
  selectedRow,
  type VatRates,
  vatRates,
} from "./vat-tool";

export function islandData(
  dataset: TaxRatesDataset,
  locale: Locale,
): { data: VatRates; text?: DatasetText } {
  const country = defaultCountry(locale);
  const text = datasetTextOf(locale);
  const data = vatRates(dataset, country, text);
  if (!selectedRow(data, { ...DEFAULTS, country }))
    throw new Error(`The tax rates dataset has no ${country} ${DEFAULTS.rateType} VAT rate`);
  return text === undefined ? { data } : { data, text };
}
