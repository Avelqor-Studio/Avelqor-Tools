import { describe, expect, it } from "vitest";
import en from "../../i18n/ui.en.json";
import type { BatchProgress } from "../../lib/batch";
import { ZIP_MAX_BYTES } from "../../lib/zip/limits";
import type { Findings } from "./findings";
import type { CleanedFile } from "./pipeline";
import {
  ACCEPT,
  addRows,
  CONCURRENCY,
  cleanable,
  errorMessage,
  type FailCode,
  formatPosition,
  keptMessage,
  MAX_FILE_BYTES,
  MAX_FILES,
  progressMessage,
  type Row,
  residueText,
  settledPhase,
  updateRow,
  verifiedFiles,
  ZIP_NAME,
  zipErrorMessage,
  zipOffer,
} from "./state";

const findings: Findings = {
  format: "jpeg",
  complete: true,
  gps: null,
  device: null,
  taken: null,
  otherDates: [],
  software: null,
  authors: [],
  thumbnail: false,
  xmp: false,
  iptc: false,
  c2pa: false,
  comments: 0,
  otherExif: false,
  extraImages: false,
  icc: false,
  orientation: null,
  sizeMayChange: false,
};

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);
const cleaned = (size: number): CleanedFile => ({
  blob: { size } as Blob,
  removedBytes: 1,
  after: findings,
});
const row = (id: number, phase: Row["phase"], name = `f${id}.jpg`): Row => ({
  id,
  file: file(name),
  phase,
  reveal: false,
});
const progress = (counts: Partial<BatchProgress>): BatchProgress => ({
  type: "progress",
  succeeded: 0,
  failed: 0,
  cancelled: 0,
  total: 0,
  final: false,
  announce: true,
  ...counts,
});

describe("limits", () => {
  it("uses the recorded values", () => {
    expect(MAX_FILE_BYTES).toBe(100 * 1024 * 1024);
    expect(MAX_FILES).toBe(100);
    expect(CONCURRENCY).toBe(2);
    expect(ZIP_NAME).toBe("images-without-metadata.zip");
    expect(ACCEPT).toEqual(expect.arrayContaining([".heic", "image/heif", ".webp"]));
  });
});

describe("addRows", () => {
  it("appends rows to scan with consecutive ids", () => {
    const { rows, added, skipped } = addRows([], [file("a.jpg"), file("b.png")], 5);
    expect(rows.map((r) => [r.id, r.file.name, r.phase.kind])).toEqual([
      [5, "a.jpg", "scanning"],
      [6, "b.png", "scanning"],
    ]);
    expect(added).toHaveLength(2);
    expect(skipped).toBe(0);
  });

  it("stops at MAX_FILES in total", () => {
    const full = addRows(
      [],
      Array.from({ length: 99 }, (_, i) => file(`${i}.jpg`)),
      1,
    ).rows;
    const result = addRows(full, [file("x.jpg"), file("y.jpg"), file("z.jpg")], 100);
    expect(result.rows).toHaveLength(100);
    expect(result.added.map((r) => r.file.name)).toEqual(["x.jpg"]);
    expect(result.skipped).toBe(2);
  });
});

describe("transitions", () => {
  it("updates one row", () => {
    const rows = [row(1, { kind: "scanning" }), row(2, { kind: "scanning" })];
    const next = updateRow(rows, 2, { reveal: true });
    expect(next.map((r) => r.reveal)).toEqual([false, true]);
    expect(next[0]).toBe(rows[0]);
  });

  it("settles failures and cancels, keeping the findings", () => {
    const cleaning = row(1, { kind: "cleaning", findings });
    expect(settledPhase(cleaning, "clean", { status: "cancelled" })).toEqual({
      kind: "cancelled",
      stage: "clean",
      findings,
    });
    expect(
      settledPhase(cleaning, "clean", { status: "failed", code: "cancelled", detail: "" }).kind,
    ).toBe("cancelled");
    expect(
      settledPhase(row(2, { kind: "scanning" }), "scan", {
        status: "failed",
        code: "heic",
        detail: "x",
      }),
    ).toEqual({ kind: "failed", stage: "scan", findings: null, code: "heic", detail: "x" });
  });

  it("cleans found rows, cancelled cleans and retryable failures only", () => {
    const rows = [
      row(1, { kind: "found", findings }),
      row(2, { kind: "cancelled", stage: "clean", findings }),
      row(3, { kind: "failed", stage: "clean", findings, code: "worker-crashed", detail: "" }),
      row(4, { kind: "failed", stage: "clean", findings, code: "unreadable", detail: "" }),
      row(5, { kind: "failed", stage: "scan", findings: null, code: "heic", detail: "" }),
      row(6, { kind: "cancelled", stage: "scan", findings: null }),
      row(7, { kind: "verified", findings, cleaned: cleaned(1) }),
      row(8, { kind: "scanning" }),
    ];
    expect(cleanable(rows).map((r) => r.id)).toEqual([1, 2, 3]);
  });
});

describe("downloads", () => {
  it("keeps original names and offers a ZIP from two verified files", () => {
    const one = [row(1, { kind: "verified", findings, cleaned: cleaned(5) }, "Fotoğraf.JPG")];
    expect(verifiedFiles(one)).toEqual([{ name: "Fotoğraf.JPG", data: { size: 5 } }]);
    expect(zipOffer(one)).toBe("none");
    const two = [
      ...one,
      row(2, { kind: "verified", findings, cleaned: cleaned(5) }, "Fotoğraf.JPG"),
    ];
    expect(zipOffer(two)).toBe("ready");
    expect(verifiedFiles(two).map((f) => f.name)).toEqual(["Fotoğraf.JPG", "Fotoğraf.JPG"]);
  });

  it("says too-large above ZIP_MAX_BYTES", () => {
    const big = [
      row(1, { kind: "verified", findings, cleaned: cleaned(ZIP_MAX_BYTES) }),
      row(2, { kind: "verified", findings, cleaned: cleaned(1) }),
    ];
    expect(zipOffer(big)).toBe("too-large");
    // formatBytes uses decimal units: 512 MiB = 536.9 MB.
    expect(zipErrorMessage("zip-too-large")).toContain("536.9 MB");
    expect(zipErrorMessage("worker-crashed")).toBe(en["exif.zip.failed"]);
  });
});

describe("messages", () => {
  const CODES: readonly FailCode[] = [
    "heic",
    "unsupported-format",
    "too-large",
    "read-failed",
    "unreadable",
    "limit",
    "unsupported-marker",
    "unsupported-chunk",
    "crc-mismatch",
    "orientation-conflict",
    "internal-error",
    "verification-failed",
    "cancelled",
    "out-of-memory",
    "worker-crashed",
    "worker-unavailable",
  ];

  it("has a specific message for every code", () => {
    const messages = CODES.map((code) => errorMessage(code, "gps"));
    expect(new Set(messages).size).toBe(CODES.length);
    for (const message of messages) expect(message).not.toMatch(/[{}]/);
  });

  it("names the size limit and what verification found", () => {
    expect(errorMessage("too-large", "")).toContain("104.9 MB"); // 100 MiB
    expect(errorMessage("verification-failed", "gps,xmp,bogus")).toContain(
      "location and XMP metadata still found",
    );
    expect(residueText("")).toBe("unreadable parts");
  });

  it("announces running and final counts", () => {
    expect(progressMessage("scan", progress({ succeeded: 1, failed: 1, total: 4 }))).toBe(
      "Checking files: 2 of 4 done.",
    );
    expect(
      progressMessage("clean", progress({ succeeded: 3, failed: 1, cancelled: 1, final: true })),
    ).toBe("Cleaned and verified 3 files. 1 file could not be cleaned. Canceled: 1.");
    expect(progressMessage("scan", progress({ succeeded: 1, final: true }))).toBe(
      "Checked 1 file.",
    );
  });

  it("formats coordinates with hemispheres", () => {
    expect(formatPosition({ latitude: -33.8567833, longitude: 151.2152972 })).toBe(
      "33.856783° S, 151.215297° E",
    );
    expect(formatPosition({ latitude: 48.858222, longitude: -2.2945 })).toBe(
      "48.858222° N, 2.294500° W",
    );
  });

  it("lists what the cleaned file keeps", () => {
    expect(keptMessage({ ...findings, icc: true, orientation: 6 })).toBe(en["exif.kept.both"]);
    expect(keptMessage({ ...findings, icc: true })).toBe(en["exif.kept.icc"]);
    expect(keptMessage({ ...findings, orientation: 3 })).toBe(en["exif.kept.orientation"]);
    expect(keptMessage(findings)).toBeNull();
  });
});
