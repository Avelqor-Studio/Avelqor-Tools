// CPI dataset schema. The data is `cpi.json`, written by `scripts/cpi.ts` from each
// agency's official file; nothing in it is typed by hand. Refresh: `pnpm data:cpi`.
import { isCurrencyCode } from "../../lib/finance/currency.ts";

export const CPI_SCHEMA_VERSION = 1;

/** A downloaded official file and the snapshot of it kept in `snapshots/`. */
export interface CpiDownload {
  url: string;
  bytes: number;
  /** SHA-256 of the file as downloaded. */
  sha256: string;
  /** Path of the snapshot, relative to the repo root. */
  snapshot: string;
  /** SHA-256 of the snapshot: the same as `sha256` unless the snapshot is an extract. */
  snapshotSha256: string;
  /** The snapshot keeps only the header and this series' lines, verbatim. */
  extract: boolean;
}

interface CpiLicence {
  name: string;
  /** The reuse clause, quoted exactly from `clauseUrl`. */
  clause: string;
  clauseUrl: string;
}

export interface CpiSource {
  agency: string;
  seriesId: string;
  seriesName: string;
  /** Index reference period as the agency states it, e.g. "1982-84=100". */
  base: string;
  frequency: "monthly";
  /** First and last month in `values`, "YYYY-MM". */
  firstPeriod: string;
  lastPeriod: string;
  /** Date the latest value was published, "YYYY-MM-DD". */
  published: string;
  /** Date the files were downloaded, "YYYY-MM-DD". */
  retrieved: string;
  /** The agency's page for the series, for citing. */
  pageUrl: string;
  downloads: CpiDownload[];
  licence: CpiLicence;
  /** Credit line to show next to the figures. */
  attribution: string;
}

/** A month without a value, with the agency's own note on why. */
export interface CpiGap {
  period: string;
  note: string;
}

export interface CpiSeries {
  source: CpiSource;
  /** One value per month from `firstPeriod` to `lastPeriod`; `null` is a gap. */
  values: (number | null)[];
  gaps: CpiGap[];
}

export interface CpiDataset {
  schemaVersion: typeof CPI_SCHEMA_VERSION;
  /** Date of the last refresh, "YYYY-MM-DD". */
  lastUpdated: string;
  /** Keyed by ISO 4217 code. */
  currencies: Record<string, CpiSeries>;
}

// --- Months ------------------------------------------------------------------------------------

const PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isPeriod = (value: unknown): value is string =>
  typeof value === "string" && PERIOD.test(value);

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Months since year 0: "2026-10" → 2026 × 12 + 9. */
export function monthIndex(period: string): number {
  const match = PERIOD.exec(period);
  if (match === null) throw new Error(`Not a "YYYY-MM" period: ${period}`);
  return Number(match[1]) * 12 + Number(match[2]) - 1;
}

export function periodAt(index: number): string {
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export const addMonths = (period: string, months: number) => periodAt(monthIndex(period) + months);

/** The value for a month: a number, `null` for a gap, `undefined` outside the series. */
export function cpiValue(series: CpiSeries, period: string): number | null | undefined {
  const offset = monthIndex(period) - monthIndex(series.source.firstPeriod);
  return offset < 0 || offset >= series.values.length ? undefined : series.values[offset];
}

// --- Validation --------------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";
const isHttps = (value: unknown): value is string =>
  typeof value === "string" && /^https:\/\/[^\s]+$/.test(value);
const isSha256 = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

const TEXT_FIELDS = ["agency", "seriesId", "seriesName", "base", "attribution"] as const;

function validateDownload(download: unknown, at: string): string[] {
  if (!isObject(download)) return [`${at}: not an object`];
  const issues: string[] = [];
  if (!isHttps(download["url"])) issues.push(`${at}.url: not an https URL`);
  if (!Number.isInteger(download["bytes"]) || (download["bytes"] as number) <= 0)
    issues.push(`${at}.bytes: not a positive integer`);
  if (!isSha256(download["sha256"])) issues.push(`${at}.sha256: not a SHA-256 hex digest`);
  if (!isSha256(download["snapshotSha256"]))
    issues.push(`${at}.snapshotSha256: not a SHA-256 hex digest`);
  if (!isText(download["snapshot"]) || !download["snapshot"].startsWith("src/data/cpi/snapshots/"))
    issues.push(`${at}.snapshot: not a path under src/data/cpi/snapshots/`);
  if (typeof download["extract"] !== "boolean") issues.push(`${at}.extract: not a boolean`);
  else if (!download["extract"] && download["sha256"] !== download["snapshotSha256"])
    issues.push(`${at}: a full snapshot must have the download's SHA-256`);
  return issues;
}

function validateSource(source: unknown, at: string): string[] {
  if (!isObject(source)) return [`${at}: not an object`];
  const issues: string[] = [];
  for (const field of TEXT_FIELDS)
    if (!isText(source[field])) issues.push(`${at}.${field}: missing`);
  if (source["frequency"] !== "monthly") issues.push(`${at}.frequency: not "monthly"`);
  for (const field of ["firstPeriod", "lastPeriod"] as const)
    if (!isPeriod(source[field])) issues.push(`${at}.${field}: not a "YYYY-MM" period`);
  for (const field of ["published", "retrieved"] as const)
    if (!isDate(source[field])) issues.push(`${at}.${field}: not a "YYYY-MM-DD" date`);
  if (!isHttps(source["pageUrl"])) issues.push(`${at}.pageUrl: not an https URL`);
  const downloads = source["downloads"];
  if (!Array.isArray(downloads) || downloads.length === 0)
    issues.push(`${at}.downloads: no download recorded`);
  else
    downloads.forEach((download, index) => {
      issues.push(...validateDownload(download, `${at}.downloads[${index}]`));
    });
  const licence = source["licence"];
  if (!isObject(licence)) issues.push(`${at}.licence: missing`);
  else {
    if (!isText(licence["name"])) issues.push(`${at}.licence.name: missing`);
    if (!isText(licence["clause"])) issues.push(`${at}.licence.clause: missing`);
    if (!isHttps(licence["clauseUrl"])) issues.push(`${at}.licence.clauseUrl: not an https URL`);
  }
  if (issues.length > 0) return issues;
  const { firstPeriod, lastPeriod, published, retrieved } = source as unknown as CpiSource;
  if (monthIndex(firstPeriod) > monthIndex(lastPeriod))
    issues.push(`${at}: firstPeriod is after lastPeriod`);
  if (monthIndex(lastPeriod) >= monthIndex(published.slice(0, 7)))
    issues.push(`${at}: lastPeriod ${lastPeriod} is not before the month it was published`);
  if (published > retrieved) issues.push(`${at}: published ${published} is after retrieved`);
  return issues;
}

function validateSeries(series: unknown, at: string, lastUpdated: string): string[] {
  if (!isObject(series)) return [`${at}: not an object`];
  const issues = validateSource(series["source"], `${at}.source`);
  const values = series["values"];
  const gaps = series["gaps"];
  if (!Array.isArray(values)) issues.push(`${at}.values: not an array`);
  if (!Array.isArray(gaps)) issues.push(`${at}.gaps: not an array`);
  if (issues.length > 0 || !Array.isArray(values) || !Array.isArray(gaps)) return issues;

  const source = series["source"] as CpiSource;
  if (source.retrieved > lastUpdated)
    issues.push(`${at}.source: retrieved ${source.retrieved} is after lastUpdated`);
  const months = monthIndex(source.lastPeriod) - monthIndex(source.firstPeriod) + 1;
  if (values.length !== months)
    issues.push(`${at}.values: ${values.length} values for ${months} months`);
  values.forEach((value, index) => {
    if (value !== null && !(typeof value === "number" && Number.isFinite(value) && value > 0))
      issues.push(`${at}.values[${index}]: not a positive number or null`);
  });
  if (values[0] === null) issues.push(`${at}.values: the first month is a gap`);
  if (values.at(-1) === null) issues.push(`${at}.values: the last month is a gap`);

  const first = monthIndex(source.firstPeriod);
  const nulls = values.flatMap((value, index) => (value === null ? [periodAt(first + index)] : []));
  const gapPeriods: string[] = [];
  gaps.forEach((gap, index) => {
    if (!isObject(gap) || !isPeriod(gap["period"]) || !isText(gap["note"]))
      issues.push(`${at}.gaps[${index}]: needs a "YYYY-MM" period and a note`);
    else gapPeriods.push(gap["period"]);
  });
  if (gapPeriods.join() !== nulls.join())
    issues.push(
      `${at}.gaps: [${gapPeriods.join(", ")}] do not match the null values [${nulls.join(", ")}]`,
    );
  return issues;
}

/** Every rule the dataset breaks, as readable messages; empty when it is valid. */
export function validateCpiDataset(data: unknown): string[] {
  if (!isObject(data)) return ["dataset: not an object"];
  const issues: string[] = [];
  if (data["schemaVersion"] !== CPI_SCHEMA_VERSION)
    issues.push(`schemaVersion: expected ${CPI_SCHEMA_VERSION}`);
  if (!isDate(data["lastUpdated"])) issues.push(`lastUpdated: not a "YYYY-MM-DD" date`);
  const currencies = data["currencies"];
  if (!isObject(currencies) || Object.keys(currencies).length === 0)
    return [...issues, "currencies: none"];
  const lastUpdated = isDate(data["lastUpdated"]) ? data["lastUpdated"] : "9999-12-31";
  for (const [code, series] of Object.entries(currencies)) {
    if (!isCurrencyCode(code)) issues.push(`currencies.${code}: not an ISO 4217 code`);
    issues.push(...validateSeries(series, `currencies.${code}`, lastUpdated));
  }
  return issues;
}

// --- Staleness ---------------------------------------------------------------------------------

/**
 * Each agency publishes month M by about the 20th of M + 1, so the newest month is at most about
 * 50 days old before the next release. Past 62 days from the end of its last month a series has
 * missed a release by about two weeks: stale, unless the source was re-checked within the last 7
 * days (the agency itself is late, e.g. BLS in a funding lapse).
 */
export const CPI_MAX_AGE_DAYS = 62;
const CPI_RECHECK_DAYS = 7;

const DAY = 86_400_000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Days from the end of the series' last month to `today` ("YYYY-MM-DD"). */
export function cpiAgeDays(series: CpiSeries, today: string): number {
  const nextMonth = addMonths(series.source.lastPeriod, 1);
  return Math.round((utc(today) - utc(`${nextMonth}-01`)) / DAY) + 1;
}

/** One message per stale currency; empty when every series is fresh. */
export function staleCurrencies(dataset: CpiDataset, today: string): string[] {
  return Object.entries(dataset.currencies).flatMap(([code, series]) => {
    const age = cpiAgeDays(series, today);
    const sinceCheck = Math.round((utc(today) - utc(series.source.retrieved)) / DAY);
    if (age <= CPI_MAX_AGE_DAYS || sinceCheck <= CPI_RECHECK_DAYS) return [];
    return [
      `${code}: last month ${series.source.lastPeriod} is ${age} days old (limit ${CPI_MAX_AGE_DAYS}) and the source was last checked ${series.source.retrieved}: run pnpm data:cpi`,
    ];
  });
}
