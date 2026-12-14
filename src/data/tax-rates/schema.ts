// VAT, GST and sales tax rates dataset schema. The data is `rates.json`,
// typed by hand from the verbatim lines in `evidence/`, which `scripts/tax-rates-evidence.ts`
// captures from each official source. Refresh: `pnpm data:tax-rates`.
import { isCurrencyCode } from "../../lib/finance/currency.ts";
import { isRate, rateFraction } from "./rate.ts";

export { isRate };

const TAX_RATES_SCHEMA_VERSION = 1;

/**
 * Days after which a row's "rates checked" date is old enough to warn (never to fail: a late
 * re-check must not block an unrelated change): a quarter plus the slack for a re-check run late.
 */
export const TAX_RATES_MAX_AGE_DAYS = 100;

/**
 * The tax's family by its official name, not its mechanism: `gst` for a goods and services tax,
 * `sales_tax` for a tax named a sales tax, `vat` for a value added tax or a consumption tax.
 */
type TaxKind = "vat" | "gst" | "sales_tax";
type TaxLevel = "national" | "state" | "province";

/** `reduced-N` counts the reduced rates of one tax from the lowest (`reduced-1`) up. */
type RateType = "standard" | `reduced-${number}` | "super-reduced" | "parking" | "zero";

interface TaxSource {
  /** Who publishes the page, e.g. "HM Revenue & Customs (GOV.UK)". */
  authority: string;
  /** The page's title or the part of it that states the rates. */
  title: string;
  url: string;
  /** "page": an HTML page; "service": an official data service (TEDB's SOAP service). */
  method: "page" | "service";
}

/** A verbatim fragment of another source that states the same rate. */
interface TaxCrossCheck {
  source: string;
  excerpt: string;
}

interface TaxDate {
  /** "YYYY-MM-DD". */
  date: string;
  /** Verbatim fragment of the row's source that states the date. */
  excerpt: string;
}

export interface TaxRate {
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** ISO 3166-2 code of the state or province; absent on a national row. */
  subdivision?: string;
  level: TaxLevel;
  tax: TaxKind;
  /** The tax's official name in English, e.g. "Goods and services tax". */
  taxName: string;
  /** ISO 4217 code of the currency prices are in. */
  currency: string;
  rateType: RateType;
  /** Percent as a decimal string ("25.5", "9.975"): exact, no binary floating point. */
  rate: string;
  /** What a reduced or zero rate covers, short, from the source. */
  label?: string;
  /** The date the rate took effect, where the source gives it. */
  effective?: TaxDate;
  /** An official, already-legislated change, where the source gives one. */
  scheduled?: TaxDate & { rate: string };
  /**
   * US state rows only. The row is the state's base rate; the dataset holds no county, city,
   * district or transit rate. Whether such taxes exist, as the row's source states it: `added`
   * (some places add their own, so the base rate is not always the total due), `none` (the
   * source says no local sales tax is levied), or `not-stated` (the captured lines do not say;
   * a page should treat local taxes as possible).
   */
  localTaxes?: "added" | "none" | "not-stated";
  /** Verbatim fragment of the row's source that states `localTaxes` when it is `added` or `none`. */
  localTaxesExcerpt?: string;
  /** Key in `sources`. */
  source: string;
  /** "Rates checked": the day the source was read, "YYYY-MM-DD". */
  checked: string;
  /** Verbatim fragment of the source that states the rate. */
  excerpt: string;
  crossCheck?: TaxCrossCheck;
}

export interface TaxRatesDataset {
  schemaVersion: typeof TAX_RATES_SCHEMA_VERSION;
  /** Date of the last change to the data, "YYYY-MM-DD". */
  lastUpdated: string;
  sources: Record<string, TaxSource>;
  rates: TaxRate[];
}

// --- Values ------------------------------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const RATE_TYPE = /^(standard|reduced-[1-9]|super-reduced|parking|zero)$/;
const SUBDIVISION = /^([A-Z]{2})-[A-Z0-9]{1,3}$/;

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });
/**
 * Two-letter codes ICU names that are not assigned ISO 3166-1 country codes: groupings (EU, EZ,
 * UN, QO), codes ISO reserves for territories it does not list (AC, CP, CQ, DG, EA, IC, TA) and
 * user-assigned codes (XA, XB, XK, ZZ). Without them and the withdrawn codes, ICU 78 names 249
 * codes, as many as ISO 3166-1 assigns. No row needs any of them.
 */
const NOT_COUNTRIES = new Set("AC CP CQ DG EA EU EZ IC QO TA UN XA XB XK ZZ".split(" "));
/**
 * ISO 3166-1 alpha-2, as far as ICU knows the code (an unknown code is returned unchanged), minus
 * NOT_COUNTRIES and the withdrawn codes ICU maps to a current one (BU, DD, UK, YU, …).
 */
export const isCountryCode = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[A-Z]{2}$/.test(value) &&
  !NOT_COUNTRIES.has(value) &&
  regionNames.of(value) !== value &&
  Intl.getCanonicalLocales(`und-${value}`)[0] === `und-${value}`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";
const isHttps = (value: unknown): value is string =>
  typeof value === "string" && /^https:\/\/[^\s]+$/.test(value);

// --- Validation --------------------------------------------------------------------------------

function validateSource(source: unknown, at: string): string[] {
  if (!isObject(source)) return [`${at}: not an object`];
  const issues: string[] = [];
  for (const key of ["authority", "title"] as const)
    if (!isText(source[key])) issues.push(`${at}.${key}: missing`);
  if (!isHttps(source["url"])) issues.push(`${at}.url: not an https URL`);
  if (source["method"] !== "page" && source["method"] !== "service")
    issues.push(`${at}.method: not "page" or "service"`);
  return issues;
}

function validateDate(value: unknown, at: string, withRate: boolean): string[] {
  if (!isObject(value)) return [`${at}: not an object`];
  const issues: string[] = [];
  if (!isDate(value["date"])) issues.push(`${at}.date: not a "YYYY-MM-DD" date`);
  if (!isText(value["excerpt"])) issues.push(`${at}.excerpt: missing`);
  if (withRate && !isRate(value["rate"])) issues.push(`${at}.rate: not a percent from 0 to 100`);
  return issues;
}

function validateRate(
  row: unknown,
  at: string,
  sources: Record<string, unknown>,
  lastUpdated: unknown,
): string[] {
  if (!isObject(row)) return [`${at}: not an object`];
  const issues: string[] = [];
  const { country, subdivision, level } = row;
  if (!isCountryCode(country)) issues.push(`${at}.country: not an ISO 3166-1 alpha-2 code`);
  if (level === "national") {
    if (subdivision !== undefined) issues.push(`${at}.subdivision: set on a national row`);
  } else if (level === "state" || level === "province") {
    const match = typeof subdivision === "string" ? SUBDIVISION.exec(subdivision) : null;
    if (match === null || match[1] !== country)
      issues.push(`${at}.subdivision: not an ISO 3166-2 code of ${String(country)}`);
  } else issues.push(`${at}.level: not "national", "state" or "province"`);
  if (row["tax"] !== "vat" && row["tax"] !== "gst" && row["tax"] !== "sales_tax")
    issues.push(`${at}.tax: not "vat", "gst" or "sales_tax"`);
  if (!isText(row["taxName"])) issues.push(`${at}.taxName: missing`);
  if (typeof row["currency"] !== "string" || !isCurrencyCode(row["currency"]))
    issues.push(`${at}.currency: not an ISO 4217 code`);
  if (typeof row["rateType"] !== "string" || !RATE_TYPE.test(row["rateType"]))
    issues.push(`${at}.rateType: not standard, reduced-N, super-reduced, parking or zero`);
  if (!isRate(row["rate"])) issues.push(`${at}.rate: not a percent from 0 to 100`);
  else if ((row["rate"] === "0") !== (row["rateType"] === "zero"))
    issues.push(`${at}.rate: 0 is the zero rate's only value`);
  if (row["label"] !== undefined && !isText(row["label"])) issues.push(`${at}.label: empty`);
  if (row["effective"] !== undefined)
    issues.push(...validateDate(row["effective"], `${at}.effective`, false));
  if (row["scheduled"] !== undefined)
    issues.push(...validateDate(row["scheduled"], `${at}.scheduled`, true));
  const local = row["localTaxes"];
  const usState = country === "US" && level === "state";
  if (local === undefined) {
    if (usState) issues.push(`${at}.localTaxes: missing on a US state row`);
  } else if (!usState) issues.push(`${at}.localTaxes: set on a row that is not a US state`);
  else if (local !== "added" && local !== "none" && local !== "not-stated")
    issues.push(`${at}.localTaxes: not "added", "none" or "not-stated"`);
  const localExcerpt = row["localTaxesExcerpt"];
  if ((local === "added" || local === "none") !== (localExcerpt !== undefined))
    issues.push(`${at}.localTaxesExcerpt: required with "added" or "none", and only then`);
  else if (localExcerpt !== undefined && !isText(localExcerpt))
    issues.push(`${at}.localTaxesExcerpt: empty`);
  if (!isText(row["source"])) issues.push(`${at}.source: missing`);
  else if (!(row["source"] in sources))
    issues.push(`${at}.source: "${row["source"]}" is not in sources`);
  if (!isDate(row["checked"])) issues.push(`${at}.checked: not a "YYYY-MM-DD" date`);
  else if (isDate(lastUpdated) && row["checked"] > lastUpdated)
    issues.push(`${at}.checked: after lastUpdated`);
  if (!isText(row["excerpt"])) issues.push(`${at}.excerpt: missing`);
  const cross = row["crossCheck"];
  if (cross !== undefined) {
    if (!isObject(cross)) issues.push(`${at}.crossCheck: not an object`);
    else {
      if (!isText(cross["source"]) || !(cross["source"] in sources))
        issues.push(`${at}.crossCheck.source: not in sources`);
      else if (cross["source"] === row["source"])
        issues.push(`${at}.crossCheck.source: the row's own source`);
      if (!isText(cross["excerpt"])) issues.push(`${at}.crossCheck.excerpt: missing`);
    }
  }
  return issues;
}

/** One tax in one place: a country, or a state or province of it. */
const taxKey = (row: Pick<TaxRate, "country" | "subdivision" | "tax">): string =>
  `${row.subdivision ?? row.country}/${row.tax}`;

/** Every issue as "path: problem"; an empty list means valid. */
export function validateTaxRates(data: unknown): string[] {
  if (!isObject(data)) return ["dataset: not an object"];
  const issues: string[] = [];
  if (data["schemaVersion"] !== TAX_RATES_SCHEMA_VERSION)
    issues.push(`schemaVersion: not ${TAX_RATES_SCHEMA_VERSION}`);
  if (!isDate(data["lastUpdated"])) issues.push('lastUpdated: not a "YYYY-MM-DD" date');
  const sources = isObject(data["sources"]) ? data["sources"] : {};
  if (!isObject(data["sources"])) issues.push("sources: not an object");
  for (const [id, source] of Object.entries(sources)) {
    if (!/^[a-z0-9-]+$/.test(id)) issues.push(`sources.${id}: id is not kebab-case`);
    issues.push(...validateSource(source, `sources.${id}`));
  }
  const rows = Array.isArray(data["rates"]) ? data["rates"] : [];
  if (!Array.isArray(data["rates"]) || rows.length === 0)
    issues.push("rates: not a non-empty array");
  rows.forEach((row, index) => {
    issues.push(...validateRate(row, `rates[${index}]`, sources, data["lastUpdated"]));
  });
  if (issues.length > 0) return issues;

  // Whole-dataset rules, on rows that are valid one by one.
  const typed = rows as TaxRate[];
  const seen = new Set<string>();
  const byTax = new Map<string, TaxRate[]>();
  typed.forEach((row, index) => {
    const key = `${taxKey(row)}/${row.rateType}`;
    if (seen.has(key)) issues.push(`rates[${index}]: duplicate of ${key}`);
    seen.add(key);
    byTax.set(taxKey(row), [...(byTax.get(taxKey(row)) ?? []), row]);
  });
  for (const [key, group] of byTax) {
    if (group.filter((row) => row.rateType === "standard").length !== 1)
      issues.push(`${key}: not exactly one standard rate`);
    const reduced = group
      .filter((row) => row.rateType.startsWith("reduced-"))
      .sort((a, b) => a.rateType.localeCompare(b.rateType, "en", { numeric: true }));
    reduced.forEach((row, index) => {
      if (row.rateType !== `reduced-${index + 1}`)
        issues.push(`${key}: reduced rates are not numbered 1…${reduced.length}`);
      const previous = reduced[index - 1];
      if (previous !== undefined && compareRates(previous.rate, row.rate) >= 0)
        issues.push(`${key}: ${row.rateType} is not above ${previous.rateType}`);
    });
    for (const field of ["level", "taxName", "currency"] as const)
      if (new Set(group.map((row) => row[field])).size > 1)
        issues.push(`${key}: rows disagree on ${field}`);
  }
  return [...new Set(issues)];
}

/** Compares two valid rates exactly. */
export function compareRates(a: string, b: string): number {
  const x = rateFraction(a);
  const y = rateFraction(b);
  return x.numerator * y.denominator - y.numerator * x.denominator;
}

/** Days from a row's "rates checked" date to `today` ("YYYY-MM-DD"). */
export const checkedAgeDays = (row: Pick<TaxRate, "checked">, today: string): number =>
  Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${row.checked}T00:00:00Z`)) / 86_400_000,
  );

/** One line per source whose rows were last checked more than `TAX_RATES_MAX_AGE_DAYS` ago. */
export function staleSources(data: TaxRatesDataset, today: string): string[] {
  const oldest = new Map<string, string>();
  for (const row of data.rates) {
    const seen = oldest.get(row.source);
    if (seen === undefined || row.checked < seen) oldest.set(row.source, row.checked);
  }
  return [...oldest]
    .filter(([, checked]) => checkedAgeDays({ checked }, today) > TAX_RATES_MAX_AGE_DAYS)
    .map(
      ([source, checked]) =>
        `${source}: rates last checked ${checked}, more than ${TAX_RATES_MAX_AGE_DAYS} days ago: run pnpm data:tax-rates and re-check`,
    );
}
