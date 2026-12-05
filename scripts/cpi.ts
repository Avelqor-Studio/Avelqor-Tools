// CPI dataset refresh: `pnpm data:cpi`. Run by hand, never in CI or the build.
//
// Two phases. First it downloads every source's official file, parses it and validates the whole
// dataset, all in memory. Only when every source has succeeded does it write the snapshots to
// src/data/cpi/snapshots/ (the BLS file is 2.7 MB, so only its header and this series' lines are
// kept, verbatim) and then src/data/cpi/cpi.json. A failure in any source leaves every file as
// it was. Values are copied as published: a month without a value stays a gap with the agency's
// note. Any surprise (an unknown flag, a missing header, a different series) stops the refresh
// instead of guessing. Each series' source and licence is recorded in cpi.json.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CPI_SCHEMA_VERSION,
  type CpiDataset,
  type CpiDownload,
  type CpiGap,
  type CpiSeries,
  type CpiSource,
  isPeriod,
  monthIndex,
  periodAt,
  validateCpiDataset,
} from "../src/data/cpi/schema.ts";

export const DATASET_PATH = "src/data/cpi/cpi.json";
const SNAPSHOTS = "src/data/cpi/snapshots";
/**
 * A plain client name; no personal or project details go to the agencies. If the BLS
 * file server starts refusing it, the fallback is the BLS Public Data API.
 */
const USER_AGENT = "Mozilla/5.0 (compatible; cpi-dataset-fetch/1.0)";

/** One month as a source file has it: `value` null when the file has no figure. */
export interface Observation {
  period: string;
  value: number | null;
  /** The agency's note for a month without a value. */
  note?: string;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function number(text: string, where: string): number {
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`${where}: "${text}" is not an index value`);
  return Number(text);
}

// --- BLS: CPI-U, U.S. city average, all items, not seasonally adjusted -------------------------

export const BLS_SERIES = "CUUR0000SA0";
export const BLS_DATA_URL = "https://download.bls.gov/pub/time.series/cu/cu.data.1.AllItems";
export const BLS_FOOTNOTE_URL = "https://download.bls.gov/pub/time.series/cu/cu.footnote";

/** Footnote code → text from `cu.footnote`. */
export function parseBlsFootnotes(text: string): Map<string, string> {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines[0]?.split("\t").map((cell) => cell.trim())[0] !== "footnote_code")
    throw new Error("cu.footnote: unexpected header");
  return new Map(
    lines.slice(1).map((line) => {
      const [code = "", note = ""] = line.split("\t").map((cell) => cell.trim());
      return [code, note];
    }),
  );
}

/** The file's header line and every line of `series`, byte for byte. */
export function blsExtract(text: string, series = BLS_SERIES): string {
  const lines = text.split("\n");
  const keep = lines.filter((line, index) => index === 0 || line.split("\t")[0]?.trim() === series);
  return `${keep.join("\n")}\n`;
}

/** Monthly observations of `series` (M13, the annual average, is skipped). */
export function parseBls(
  text: string,
  footnotes: Map<string, string>,
  series = BLS_SERIES,
): Observation[] {
  const lines = text.split(/\r?\n/);
  const header = lines[0]?.split("\t").map((cell) => cell.trim());
  if (header?.join() !== "series_id,year,period,value,footnote_codes")
    throw new Error("BLS data file: unexpected header");
  const observations: Observation[] = [];
  for (const line of lines.slice(1)) {
    const [id, year = "", period = "", value = "", codes = ""] = line
      .split("\t")
      .map((cell) => cell.trim());
    if (id !== series || period === "M13") continue;
    if (!/^\d{4}$/.test(year) || !/^M(0[1-9]|1[0-2])$/.test(period))
      throw new Error(`BLS ${series}: unexpected period ${year} ${period}`);
    const where = `BLS ${series} ${year}-${period.slice(1)}`;
    const notes = codes.split(",").filter((code) => code !== "");
    for (const code of notes)
      if (!footnotes.has(code)) throw new Error(`${where}: unknown footnote code ${code}`);
    if (value === "-") {
      if (notes.length === 0) throw new Error(`${where}: no value and no footnote`);
      observations.push({
        period: `${year}-${period.slice(1)}`,
        value: null,
        note: `BLS: ${notes.map((code) => footnotes.get(code)).join("; ")}`,
      });
    } else {
      // "R" (revised) is the only note a published value may carry; anything else needs a look.
      if (notes.some((code) => code !== "R")) throw new Error(`${where}: footnote ${codes}`);
      observations.push({ period: `${year}-${period.slice(1)}`, value: number(value, where) });
    }
  }
  return observations;
}

// --- Eurostat: HICP, euro area, all items, 2025=100 --------------------------------------------

export const EUROSTAT_KEY = "M.I25.TOTAL.EA";
export const EUROSTAT_URL = `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/PRC_HICP_MINR/${EUROSTAT_KEY}?format=SDMX-CSV`;

/** Observations and the dataset's LAST UPDATE date from an SDMX-CSV download. */
export function parseEurostat(csv: string): { observations: Observation[]; updated: string } {
  const [head = "", ...rows] = csv.split(/\r?\n/).filter((line) => line !== "");
  const columns = head.split(",");
  const col = (name: string) => {
    const index = columns.indexOf(name);
    if (index < 0) throw new Error(`Eurostat CSV: no ${name} column`);
    return index;
  };
  const at = {
    updated: col("LAST UPDATE"),
    freq: col("freq"),
    unit: col("unit"),
    coicop: col("coicop18"),
    geo: col("geo"),
    period: col("TIME_PERIOD"),
    value: col("OBS_VALUE"),
    flag: col("OBS_FLAG"),
  };
  const updates = new Set<string>();
  const observations = rows.map((row): Observation => {
    const cells = row.split(",");
    const key = [at.freq, at.unit, at.coicop, at.geo].map((index) => cells[index]).join(".");
    if (key !== EUROSTAT_KEY) throw new Error(`Eurostat CSV: unexpected series ${key}`);
    const period = cells[at.period] ?? "";
    if (!isPeriod(period)) throw new Error(`Eurostat CSV: unexpected period ${period}`);
    updates.add(cells[at.updated] ?? "");
    const value = cells[at.value] ?? "";
    const flag = cells[at.flag] ?? "";
    // A flagged figure (provisional, estimated, break in series) needs a person's look first.
    if (flag !== "") throw new Error(`Eurostat ${period}: flag "${flag}"`);
    if (value === "") throw new Error(`Eurostat ${period}: no value and no flag`);
    return { period, value: number(value, `Eurostat ${period}`) };
  });
  const [update, ...others] = [...updates];
  const date = /^(\d{2})\/(\d{2})\/(\d{2}) /.exec(update ?? "");
  if (others.length > 0 || date === null)
    throw new Error(`Eurostat CSV: unexpected LAST UPDATE [${[...updates].join(", ")}]`);
  return { observations, updated: `20${date[3]}-${date[2]}-${date[1]}` };
}

// --- ONS: CPI index 00, all items, 2015=100 (D7BT, dataset MM23) -------------------------------

export const ONS_URL =
  "https://www.ons.gov.uk/generator?format=csv&uri=/economy/inflationandpriceindices/timeseries/d7bt/mm23";

/** Monthly observations and the release date from the ONS time series CSV. */
export function parseOns(csv: string): { observations: Observation[]; released: string } {
  const rows = csv
    .split(/\r?\n/)
    .filter((line) => line !== "")
    .map((line) => [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? ""));
  const meta = (name: string) => rows.find((row) => row[0] === name)?.[1];
  if (meta("CDID") !== "D7BT" || meta("Source dataset ID") !== "MM23")
    throw new Error("ONS CSV: not series D7BT of MM23");
  const release = /^(\d{2})-(\d{2})-(\d{4})$/.exec(meta("Release date") ?? "");
  if (release === null) throw new Error("ONS CSV: no release date");
  const observations = rows.flatMap((row): Observation[] => {
    const month = /^(\d{4}) ([A-Z]{3})$/.exec(row[0] ?? "");
    if (month === null) return [];
    const index = MONTHS.indexOf(month[2] ?? "");
    if (index < 0) throw new Error(`ONS CSV: unexpected month ${row[0]}`);
    const period = `${month[1]}-${String(index + 1).padStart(2, "0")}`;
    return [{ period, value: number(row[1] ?? "", `ONS ${period}`) }];
  });
  return { observations, released: `${release[3]}-${release[2]}-${release[1]}` };
}

// --- Series ------------------------------------------------------------------------------------

/** Values from the first to the last month; a month missing from the file is a gap too. */
export function toSeries(observations: Observation[]): Pick<CpiSeries, "values" | "gaps"> & {
  firstPeriod: string;
  lastPeriod: string;
} {
  const byIndex = new Map<number, Observation>();
  for (const observation of observations) {
    const index = monthIndex(observation.period);
    if (byIndex.has(index)) throw new Error(`Duplicate month ${observation.period}`);
    byIndex.set(index, observation);
  }
  const indexes = [...byIndex.keys()].sort((a, b) => a - b);
  const first = indexes[0];
  const last = indexes.at(-1);
  if (first === undefined || last === undefined) throw new Error("No observations");
  const values: (number | null)[] = [];
  const gaps: CpiGap[] = [];
  for (let index = first; index <= last; index += 1) {
    const observation = byIndex.get(index);
    values.push(observation?.value ?? null);
    if (observation?.value == null)
      gaps.push({
        period: periodAt(index),
        note: observation?.note ?? "No value for this month in the source file",
      });
  }
  return { values, gaps, firstPeriod: periodAt(first), lastPeriod: periodAt(last) };
}

/** The dataset file: readable metadata, each series' values on one line. */
export function serialize(dataset: CpiDataset): string {
  return `${JSON.stringify(dataset, null, 2).replace(
    /"values": \[[^\]]*\]/g,
    (match) => `"values": ${JSON.stringify(JSON.parse(match.slice('"values": '.length)))}`,
  )}\n`;
}

// --- Refresh -----------------------------------------------------------------------------------

const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

export interface Fetched {
  bytes: Buffer;
  text: string;
  lastModified: string | null;
}

/** A file the refresh writes once every source has succeeded. */
export interface PendingFile {
  path: string;
  content: string | Buffer;
}

async function download(url: string): Promise<Fetched> {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    bytes,
    text: bytes.toString("utf8"),
    lastModified: response.headers.get("last-modified"),
  };
}

/** Queues the snapshot (the whole file, or `extract`) and returns its download record. */
function keep(
  pending: PendingFile[],
  url: string,
  file: Fetched,
  name: string,
  extract?: string,
): CpiDownload {
  const snapshot = `${SNAPSHOTS}/${name}`;
  const content = extract ?? file.bytes;
  pending.push({ path: snapshot, content });
  return {
    url,
    bytes: file.bytes.length,
    sha256: sha256(file.bytes),
    snapshot,
    snapshotSha256: sha256(content),
    extract: extract !== undefined,
  };
}

type StaticSource = Omit<
  CpiSource,
  "firstPeriod" | "lastPeriod" | "published" | "retrieved" | "downloads"
>;

export const SOURCES = {
  USD: {
    agency: "U.S. Bureau of Labor Statistics",
    seriesId: BLS_SERIES,
    seriesName:
      "CPI for All Urban Consumers (CPI-U), all items in U.S. city average, not seasonally adjusted",
    base: "1982-84=100",
    frequency: "monthly",
    pageUrl: "https://data.bls.gov/timeseries/CUUR0000SA0",
    licence: {
      name: "Public domain (U.S. federal government work)",
      clause:
        "The Bureau of Labor Statistics (BLS) is a Federal government agency and everything that we publish, both in hard copy and electronically, is in the public domain, except for previously copyrighted photographs and illustrations. You are free to use our public domain material without specific permission, although we do ask that you cite the Bureau of Labor Statistics as the source.",
      clauseUrl: "https://www.bls.gov/opub/copyright-information.htm",
    },
    attribution: "Source: U.S. Bureau of Labor Statistics, CPI-U (series CUUR0000SA0)",
  },
  EUR: {
    agency: "Eurostat",
    seriesId: `PRC_HICP_MINR ${EUROSTAT_KEY}`,
    seriesName:
      "Harmonised index of consumer prices (HICP), ECOICOP ver. 2, all items, euro area (changing composition), monthly index",
    base: "2025=100",
    frequency: "monthly",
    pageUrl: "https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table",
    licence: {
      name: "Eurostat copyright notice: reuse authorised for commercial and non-commercial purposes",
      clause:
        "Reuse of statistical data, metadata, publications, and other dissemination tools published on this website for commercial or non-commercial purposes is authorised provided the source is acknowledged.",
      clauseUrl: "https://ec.europa.eu/eurostat/web/main/help/copyright-notice",
    },
    attribution: "Source: Eurostat, HICP (dataset PRC_HICP_MINR)",
  },
  GBP: {
    agency: "Office for National Statistics",
    seriesId: "D7BT (MM23)",
    seriesName: "CPI INDEX 00: ALL ITEMS 2015=100",
    base: "2015=100",
    frequency: "monthly",
    pageUrl: "https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7bt/mm23",
    licence: {
      name: "Open Government Licence v3.0",
      clause:
        "You are free to: copy, publish, distribute and transmit the Information; adapt the Information; exploit the Information commercially and non-commercially for example, by combining it with other Information, or by including it in your own product or application.",
      clauseUrl: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    },
    attribution:
      "Source: Office for National Statistics, CPI index (D7BT). Contains public sector information licensed under the Open Government Licence v3.0.",
  },
} satisfies Record<string, StaticSource>;

const isoDate = (header: string | null, what: string) => {
  const time = header === null ? Number.NaN : Date.parse(header);
  if (Number.isNaN(time)) throw new Error(`${what}: no Last-Modified header`);
  return new Date(time).toISOString().slice(0, 10);
};

export interface RefreshIO {
  download: (url: string) => Promise<Fetched>;
  /** Writes one file; called only after every source has been fetched, parsed and validated. */
  write: (file: PendingFile) => void;
  /** Retrieval date, "YYYY-MM-DD". */
  today: string;
}

/** Fetches, parses and validates every source, then writes the snapshots and the dataset. */
export async function refresh(io: RefreshIO): Promise<CpiDataset> {
  const retrieved = io.today;
  const pending: PendingFile[] = [];

  const blsData = await io.download(BLS_DATA_URL);
  const blsNotes = await io.download(BLS_FOOTNOTE_URL);
  const usd = toSeries(parseBls(blsData.text, parseBlsFootnotes(blsNotes.text)));
  const usdDownloads = [
    keep(pending, BLS_DATA_URL, blsData, "bls-cuur0000sa0.txt", blsExtract(blsData.text)),
    keep(pending, BLS_FOOTNOTE_URL, blsNotes, "bls-cu.footnote.txt"),
  ];

  const eurostat = await io.download(EUROSTAT_URL);
  const eurParsed = parseEurostat(eurostat.text);
  const eur = toSeries(eurParsed.observations);
  const eurDownloads = [keep(pending, EUROSTAT_URL, eurostat, "eurostat-prc_hicp_minr-ea.csv")];

  const ons = await io.download(ONS_URL);
  const gbpParsed = parseOns(ons.text);
  const gbp = toSeries(gbpParsed.observations);
  const gbpDownloads = [keep(pending, ONS_URL, ons, "ons-d7bt-mm23.csv")];

  const series = (
    source: StaticSource,
    parsed: ReturnType<typeof toSeries>,
    published: string,
    downloads: CpiDownload[],
  ): CpiSeries => ({
    source: {
      agency: source.agency,
      seriesId: source.seriesId,
      seriesName: source.seriesName,
      base: source.base,
      frequency: source.frequency,
      firstPeriod: parsed.firstPeriod,
      lastPeriod: parsed.lastPeriod,
      published,
      retrieved,
      pageUrl: source.pageUrl,
      downloads,
      licence: source.licence,
      attribution: source.attribution,
    },
    values: parsed.values,
    gaps: parsed.gaps,
  });

  const dataset: CpiDataset = {
    schemaVersion: CPI_SCHEMA_VERSION,
    lastUpdated: retrieved,
    currencies: {
      // BLS publishes at 08:30 Eastern; the data file's Last-Modified is that release time.
      USD: series(SOURCES.USD, usd, isoDate(blsData.lastModified, "BLS"), usdDownloads),
      EUR: series(SOURCES.EUR, eur, eurParsed.updated, eurDownloads),
      GBP: series(SOURCES.GBP, gbp, gbpParsed.released, gbpDownloads),
    },
  };
  const issues = validateCpiDataset(dataset);
  if (issues.length > 0) throw new Error(`Invalid dataset:\n${issues.join("\n")}`);

  // Every source succeeded: write the snapshots, then the dataset last.
  for (const file of pending) io.write(file);
  io.write({ path: DATASET_PATH, content: serialize(dataset) });
  return dataset;
}

async function main(): Promise<void> {
  const dataset = await refresh({
    download,
    write: ({ path, content }) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    },
    today: new Date().toISOString().slice(0, 10),
  });
  for (const [code, { source, gaps }] of Object.entries(dataset.currencies))
    console.log(
      `${code}: ${source.firstPeriod}…${source.lastPeriod}, published ${source.published}, ${gaps.length} gap(s)`,
    );
  console.log(`Wrote ${DATASET_PATH}`);
}

// Run as a script (`node scripts/cpi.ts`), not when a test imports it. import.meta.main is not in
// every Node 24 release that `engines` allows, so compare paths instead.
const isEntryPoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isEntryPoint) {
  main().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exit(1);
  });
}
