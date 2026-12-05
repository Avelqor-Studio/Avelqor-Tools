import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CpiDataset } from "../src/data/cpi/schema";
import {
  blsExtract,
  DATASET_PATH,
  type PendingFile,
  parseBls,
  parseBlsFootnotes,
  parseEurostat,
  parseOns,
  refresh,
  serialize,
  toSeries,
} from "./cpi";

const dataset = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as CpiDataset;
const series = (code: string) => {
  const found = dataset.currencies[code];
  if (found === undefined) throw new Error(`no ${code}`);
  return found;
};
const snapshot = (code: string, index = 0) => {
  const download = series(code).source.downloads[index];
  if (download === undefined) throw new Error(`no download ${index} for ${code}`);
  return { download, bytes: readFileSync(download.snapshot) };
};
const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

describe("CPI snapshots match the dataset", () => {
  it("each snapshot has the SHA-256 recorded for it", () => {
    for (const { source } of Object.values(dataset.currencies))
      for (const download of source.downloads)
        expect(sha256(readFileSync(download.snapshot)), download.snapshot).toBe(
          download.snapshotSha256,
        );
  });

  it("re-parsing the snapshots gives exactly the dataset's values, gaps and dates", () => {
    const usdNotes = parseBlsFootnotes(snapshot("USD", 1).bytes.toString("utf8"));
    const usd = toSeries(parseBls(snapshot("USD").bytes.toString("utf8"), usdNotes));
    const eur = parseEurostat(snapshot("EUR").bytes.toString("utf8"));
    const gbp = parseOns(snapshot("GBP").bytes.toString("utf8"));
    for (const [code, parsed] of [
      ["USD", usd],
      ["EUR", toSeries(eur.observations)],
      ["GBP", toSeries(gbp.observations)],
    ] as const) {
      const { source, values, gaps } = series(code);
      expect({
        values,
        gaps,
        firstPeriod: source.firstPeriod,
        lastPeriod: source.lastPeriod,
      }).toEqual(parsed);
    }
    expect(series("EUR").source.published).toBe(eur.updated);
    expect(series("GBP").source.published).toBe(gbp.released);
  });

  it("the dataset file is in the refresh script's layout", () => {
    expect(readFileSync(DATASET_PATH, "utf8")).toBe(serialize(dataset));
  });
});

describe("BLS parser", () => {
  const header = "series_id        \tyear\tperiod\t       value\tfootnote_codes\r\n";
  const line = (id: string, year: number, period: string, value: string, codes = "") =>
    `${id.padEnd(17)}\t${year}\t${period}\t${value.padStart(12)}\t${codes}\r\n`;
  const notes = parseBlsFootnotes(
    "footnote_code\tfootnote_text\nR\tRevised\nX\tData unavailable\n",
  );
  const file = [
    header,
    line("CUSR0000SA0", 2025, "M10", "1.0"),
    line("CUUR0000SA0", 2025, "M09", "324.800"),
    line("CUUR0000SA0", 2025, "M10", "-", "X"),
    line("CUUR0000SA0", 2025, "M11", "324.122", "R"),
    line("CUUR0000SA0", 2025, "M13", "321.943"),
  ].join("");

  it("keeps a footnoted dash as a gap with BLS's note and skips M13 and other series", () => {
    expect(parseBls(file, notes)).toEqual([
      { period: "2025-09", value: 324.8 },
      { period: "2025-10", value: null, note: "BLS: Data unavailable" },
      { period: "2025-11", value: 324.122 },
    ]);
  });

  it("stops on an unknown footnote, a dash without one, or a non-numeric value", () => {
    expect(() => parseBls(header + line("CUUR0000SA0", 2026, "M01", "1.0", "Z"), notes)).toThrow(
      "unknown footnote code Z",
    );
    expect(() => parseBls(header + line("CUUR0000SA0", 2026, "M01", "-"), notes)).toThrow(
      "no value and no footnote",
    );
    expect(() => parseBls(header + line("CUUR0000SA0", 2026, "M01", "n/a"), notes)).toThrow(
      "is not an index value",
    );
    expect(() => parseBls(`x\n${line("CUUR0000SA0", 2026, "M01", "1.0")}`, notes)).toThrow(
      "unexpected header",
    );
  });

  it("extracts the header and the series' lines byte for byte", () => {
    expect(blsExtract(file)).toBe(
      header +
        line("CUUR0000SA0", 2025, "M09", "324.800") +
        line("CUUR0000SA0", 2025, "M10", "-", "X") +
        line("CUUR0000SA0", 2025, "M11", "324.122", "R") +
        line("CUUR0000SA0", 2025, "M13", "321.943"),
    );
  });
});

describe("Eurostat parser", () => {
  const head =
    "DATAFLOW,LAST UPDATE,freq,unit,coicop18,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
  const row = (period: string, value: string, flag = "", geo = "EA") =>
    `ESTAT:PRC_HICP_MINR(1.0),18/11/26 11:00:00,M,I25,TOTAL,${geo},${period},${value},${flag},`;

  it("reads values and the LAST UPDATE date", () => {
    expect(
      parseEurostat([head, row("2026-09", "104.32"), row("2026-10", "104.80")].join("\n")),
    ).toEqual({
      observations: [
        { period: "2026-09", value: 104.32 },
        { period: "2026-10", value: 104.8 },
      ],
      updated: "2026-11-18",
    });
  });

  it("stops on a flagged value, a missing value or another series", () => {
    expect(() => parseEurostat([head, row("2026-10", "104.80", "p")].join("\n"))).toThrow(
      'flag "p"',
    );
    expect(() => parseEurostat([head, row("2026-10", "")].join("\n"))).toThrow("no value");
    expect(() => parseEurostat([head, row("2026-10", "1", "", "EA20")].join("\n"))).toThrow(
      "unexpected series M.I25.TOTAL.EA20",
    );
  });
});

describe("ONS parser", () => {
  const csv = (cdid = "D7BT") =>
    [
      '"Title","CPI INDEX 00: ALL ITEMS 2015=100"',
      `"CDID","${cdid}"`,
      '"Source dataset ID","MM23"',
      '"Release date","18-11-2026"',
      '"2025","137.0"',
      '"2025 Q4","138.0"',
      '"2026 SEP","144.1"',
      '"2026 OCT","144.9"',
    ].join("\n");

  it("reads the monthly rows and the release date, not the annual or quarterly ones", () => {
    expect(parseOns(csv())).toEqual({
      observations: [
        { period: "2026-09", value: 144.1 },
        { period: "2026-10", value: 144.9 },
      ],
      released: "2026-11-18",
    });
  });

  it("stops on another series", () => {
    expect(() => parseOns(csv("L55O"))).toThrow("not series D7BT");
  });
});

describe("toSeries", () => {
  it("marks a month missing from the file as a gap", () => {
    expect(
      toSeries([
        { period: "2026-01", value: 1 },
        { period: "2026-03", value: 3 },
      ]),
    ).toEqual({
      values: [1, null, 3],
      gaps: [{ period: "2026-02", note: "No value for this month in the source file" }],
      firstPeriod: "2026-01",
      lastPeriod: "2026-03",
    });
  });

  it("stops on a duplicate month", () => {
    expect(() =>
      toSeries([
        { period: "2026-01", value: 1 },
        { period: "2026-01", value: 2 },
      ]),
    ).toThrow("Duplicate month 2026-01");
  });
});

describe("refresh", () => {
  // No network: each URL answers with the committed snapshot (BLS's is an extract, which parses
  // the same as the full file).
  const files = new Map(
    Object.values(dataset.currencies).flatMap(({ source }) =>
      source.downloads.map((download) => [download.url, readFileSync(download.snapshot)] as const),
    ),
  );
  const fake = (failing?: string, broken?: string) => {
    const written: PendingFile[] = [];
    return {
      today: "2026-11-23",
      written,
      async download(url: string) {
        if (url === failing) throw new Error(`${url}: HTTP 503`);
        const bytes = url === broken ? Buffer.from("not a csv") : files.get(url);
        if (bytes === undefined) throw new Error(`unexpected URL ${url}`);
        return {
          bytes,
          text: bytes.toString("utf8"),
          lastModified: "Tue, 10 Nov 2026 13:30:00 GMT",
        };
      },
      write: (file: PendingFile) => {
        written.push(file);
      },
    };
  };
  const ons = series("GBP").source.downloads[0]?.url ?? "";

  it("writes every snapshot and then the dataset, with the committed values", async () => {
    const io = fake();
    const result = await refresh(io);
    expect(io.written.map((file) => file.path)).toEqual([
      "src/data/cpi/snapshots/bls-cuur0000sa0.txt",
      "src/data/cpi/snapshots/bls-cu.footnote.txt",
      "src/data/cpi/snapshots/eurostat-prc_hicp_minr-ea.csv",
      "src/data/cpi/snapshots/ons-d7bt-mm23.csv",
      DATASET_PATH,
    ]);
    for (const code of ["USD", "EUR", "GBP"]) {
      const { source, values, gaps } = series(code);
      const fresh = result.currencies[code];
      expect(fresh?.values).toEqual(values);
      expect(fresh?.gaps).toEqual(gaps);
      expect(fresh?.source.published).toBe(source.published);
      expect(fresh?.source.lastPeriod).toBe(source.lastPeriod);
    }
  });

  it("writes nothing when the last source fails to download", async () => {
    const io = fake(ons);
    await expect(refresh(io)).rejects.toThrow("HTTP 503");
    expect(io.written).toEqual([]);
  });

  it("writes nothing when the last source fails to parse", async () => {
    const io = fake(undefined, ons);
    await expect(refresh(io)).rejects.toThrow("not series D7BT");
    expect(io.written).toEqual([]);
  });
});
