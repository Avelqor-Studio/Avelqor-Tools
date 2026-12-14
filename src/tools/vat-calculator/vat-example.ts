// The VAT page's worked example: the page shows the figures of the frontmatter
// `example`, so no number in the copy is typed by hand. The example runs the model on the stored
// rates of the page's default country (the UK in English, the UAE in Arabic): the amount with VAT
// added, the gross taken back to net (reverse VAT), the common mistake of taking the rate off a
// gross price, and the reduced and zero rates where that country has them. `result.rates` holds
// every country's standard and zero rates, and `result.sources` each VAT source's "rates checked"
// date, so the copy can't drift from the data. Names and dates are in the page locale, and on a
// page in another locale the dataset's names come from its reviewed translation (dataset-text.ts).
// Build only: the dataset is loaded once on the server.
import { loadTaxRates } from "../../data/tax-rates";
import { contentFormatters, i18nConfig, type Locale, listLocale, t } from "../../i18n";
import { CURRENCY_CODES, fromMinor, toMinor } from "../../lib/finance/currency";
import { calculateVat, MAX_AMOUNT, RATE_RULE, VAT_MODES, vatFraction } from "../../lib/finance/vat";
import { exampleReader } from "../loan-calculator/example-inputs";
import type { ToolExample } from "../types";
import { datasetName } from "./dataset-text";
import {
  checkedDate,
  countryName,
  countryRows,
  DEFAULTS,
  defaultCountry,
  typeName,
  vatRates,
} from "./vat-tool";

const dataset = await loadTaxRates();
const rates = vatRates(dataset);

const KEYS = ["mode", "amount", "country", "rateType", "currency"] as const;

/** A row's rate, or the build fails: the copy never shows a rate the dataset lacks. */
function rateOf(country: string, rateType: string): string {
  const row = countryRows(rates, country).find((other) => other.rateType === rateType);
  if (!row) throw new Error(`The tax rates dataset has no ${country} ${rateType} VAT rate`);
  return row.rate;
}

/** A row's rate, if the country has that rate type. */
const optionalRate = (country: string, rateType: string): string | undefined =>
  countryRows(rates, country).find((other) => other.rateType === rateType)?.rate;

/** "eu-youreurope" → "euYoureurope": placeholder paths take letters only. */
const pathKey = (id: string) =>
  id.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** "1/6" */
const fraction = (rate: string) => {
  const { numerator, denominator } = vatFraction(rate);
  return `${numerator}/${denominator}`;
};

function compute(
  inputs: Parameters<ToolExample["compute"]>[0],
  locale: Locale = i18nConfig.defaultLocale,
) {
  const read = exampleReader(inputs, KEYS, "VAT calculator", CURRENCY_CODES);
  const mode = read.choice("mode", VAT_MODES);
  const amount = read.number("amount");
  const country = read.text("country");
  const rateType = read.text("rateType");
  const currency = read.currency();
  if (mode !== "add")
    throw new Error('example input "mode" must be "add": the copy adds VAT first');
  if (country !== defaultCountry(locale) || rateType !== DEFAULTS.rateType)
    throw new Error("the example's country and rate are the calculator's defaults");
  const rows = countryRows(rates, country);
  if (rows[0]?.currency !== currency)
    throw new Error(`example input "currency" must be the ${country} rows' currency`);

  const name = datasetName(locale);
  const percent = contentFormatters(locale).number(PERCENT);
  const rate = rateOf(country, rateType);
  const reduced = optionalRate(country, "reduced-1");
  const zero = optionalRate(country, "zero");
  const add = calculateVat({ mode: "add", amount, rate, currency });
  const remove = calculateVat({ mode: "remove", amount: add.gross, rate, currency });
  // The mistake: the rate taken off the gross price, as if it were a net price.
  const off = calculateVat({ mode: "add", amount: add.gross, rate, currency }).vat;
  const row = rows.find((other) => other.rateType === rateType);
  const source = row ? dataset.sources[row.source] : undefined;
  if (!row || !source) throw new Error(`no source for the ${country} ${rateType} rate`);

  const vatCountries = new Set(rates.rows.map((other) => other.country));
  const eu = rates.rows.filter((other) => other.crossChecked);
  const others = [...vatCountries].filter((code) => !eu.some((other) => other.country === code));
  return {
    mode: t("vt.mode.add", {}, locale),
    vat: {
      country: countryName(country, locale),
      rate: Number(rate),
      rateLabel: t(
        "vt.typeRate",
        { type: typeName(rateType, locale), rate: percent.format(Number(rate)) },
        locale,
      ),
      decimal: Number(rate) / 100,
      multiplier: 1 + Number(rate) / 100,
      fraction: fraction(rate),
      ...(reduced === undefined
        ? {}
        : { reduced: Number(reduced), reducedFraction: fraction(reduced) }),
      ...(zero === undefined ? {} : { zero: Number(zero) }),
    },
    add,
    remove,
    mistake: {
      off,
      wrong: fromMinor(toMinor(add.gross, currency) - toMinor(off, currency), currency),
    },
    ...(reduced === undefined
      ? {}
      : {
          reducedRemove: calculateVat({
            mode: "remove",
            amount: add.gross,
            rate: reduced,
            currency,
          }),
        }),
    // Each country's standard and zero rates, by its lower-case code: `result.rates.ae.standard`.
    rates: Object.fromEntries(
      [...vatCountries].map((code) => [code.toLowerCase(), countryRates(code)]),
    ),
    countries: vatCountries.size,
    euCountries: new Set(eu.map((other) => other.country)).size,
    // The countries outside the EU, by name, for a list in brackets: "United Kingdom, Norway, …",
    // without a serial comma ("Bahrain and Japan"), as all English copy writes lists.
    otherCount: others.length,
    others: new Intl.ListFormat(listLocale(locale), { type: "conjunction" }).format(
      others.map((code) => countryName(code, locale)),
    ),
    maxAmount: MAX_AMOUNT,
    rateDecimals: RATE_RULE.decimals ?? 0,
    // Each source of a VAT rate, and TEDB, which cross-checks the EU rows: its authority, title and
    // the day its rates were checked.
    sources: Object.fromEntries(
      [...Object.keys(rates.sources), ...(eu.length > 0 ? ["eu-tedb"] : [])].map((id) => {
        const cited = dataset.sources[id];
        const checked =
          rates.rows.find((other) => other.source === id)?.checked ?? eu[0]?.checked ?? "";
        if (!cited || checked === "") throw new Error(`no source or date for "${id}"`);
        return [
          pathKey(id),
          {
            authority: name(cited.authority),
            title: cited.title,
            checked: checkedDate(checked, locale),
          },
        ];
      }),
    ),
  };
}

/** A country's standard rate, and its zero rate where it has one. */
function countryRates(code: string): { standard: number; zero?: number } {
  const zero = optionalRate(code, "zero");
  return {
    standard: Number(rateOf(code, "standard")),
    ...(zero === undefined ? {} : { zero: Number(zero) }),
  };
}

// Written in the example's own `currency` input (exampleResolver), its country's; GBP stands in here.
const money: Intl.NumberFormatOptions = { style: "currency", currency: "GBP" };
const PERCENT: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 4,
};
const amounts = (path: string) =>
  ["net", "vat", "gross"].map((key) => [`${path}.${key}`, money] as const);

export const vatExample: ToolExample = {
  compute,
  formats: Object.fromEntries([
    ...amounts("result.add"),
    ...amounts("result.remove"),
    ...amounts("result.reducedRemove"),
    ["result.mistake.off", money],
    ["result.mistake.wrong", money],
    ["example.amount", money],
    ["result.vat.rate", PERCENT],
    ["result.vat.reduced", PERCENT],
    ["result.vat.zero", PERCENT],
    ["result.vat.multiplier", { minimumFractionDigits: 2, maximumFractionDigits: 6 }],
    ["result.vat.decimal", { minimumFractionDigits: 2, maximumFractionDigits: 6 }],
    ...[...new Set(rates.rows.map((row) => row.country.toLowerCase()))].flatMap((code) => [
      [`result.rates.${code}.standard`, PERCENT] as const,
      [`result.rates.${code}.zero`, PERCENT] as const,
    ]),
  ]),
};
