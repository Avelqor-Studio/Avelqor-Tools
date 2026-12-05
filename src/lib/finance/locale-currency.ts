// The currency a visitor most likely uses, from the region of their browser locale. A starting
// point only: every finance tool lets the visitor change it, and nothing is converted.
import type { CurrencyCode } from "./currency";

const EURO_REGIONS: ReadonlySet<string> = new Set(
  "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK".split(" "),
);

const REGION_CURRENCY: Readonly<Record<string, CurrencyCode>> = {
  US: "USD",
  GB: "GBP",
  JP: "JPY",
  CH: "CHF",
  LI: "CHF",
  CA: "CAD",
  AU: "AUD",
  NZ: "NZD",
  CN: "CNY",
  HK: "HKD",
  TW: "TWD",
  KR: "KRW",
  IN: "INR",
  PK: "PKR",
  BD: "BDT",
  ID: "IDR",
  MY: "MYR",
  SG: "SGD",
  TH: "THB",
  VN: "VND",
  PH: "PHP",
  BR: "BRL",
  MX: "MXN",
  AR: "ARS",
  CL: "CLP",
  CO: "COP",
  PE: "PEN",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  PL: "PLN",
  CZ: "CZK",
  HU: "HUF",
  RO: "RON",
  UA: "UAH",
  RU: "RUB",
  TR: "TRY",
  IL: "ILS",
  AE: "AED",
  SA: "SAR",
  QA: "QAR",
  KW: "KWD",
  BH: "BHD",
  OM: "OMR",
  JO: "JOD",
  EG: "EGP",
  MA: "MAD",
  DZ: "DZD",
  TN: "TND",
  IQ: "IQD",
  NG: "NGN",
  KE: "KES",
  ZA: "ZAR",
};

function regionCurrency(locale: string): CurrencyCode {
  let region: string | undefined;
  try {
    region = new Intl.Locale(locale).maximize().region;
  } catch {
    return "USD";
  }
  if (region === undefined) return "USD";
  if (EURO_REGIONS.has(region)) return "EUR";
  return REGION_CURRENCY[region] ?? "USD";
}

/**
 * Answers by locale: `maximize()` is slow on a phone, and the finance islands ask for the same
 * locale several times while they hydrate.
 */
const answers = new Map<string, CurrencyCode>();

/** The currency of the locale's region, or USD when the region is unknown or not listed. `de` → EUR. */
export function localeCurrency(locale: string): CurrencyCode {
  let code = answers.get(locale);
  if (code === undefined) {
    code = regionCurrency(locale);
    answers.set(locale, code);
  }
  return code;
}
