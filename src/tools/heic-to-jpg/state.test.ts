import { describe, expect, it } from "vitest";
import en from "../../i18n/ui.en.json";
import { ZIP_MAX_BYTES } from "../../lib/zip/limits";
import type { Converted, ConvertOptions } from "./logic";
import { notesFor } from "./pipeline";
import {
  ACCEPT,
  addRows,
  convertedFiles,
  convertible,
  convertLabel,
  downloadNames,
  errorMessage,
  type FailCode,
  initialPhase,
  isStale,
  MAX_FILES,
  noteMessage,
  notHeicMessage,
  type Phase,
  progressMessage,
  type Row,
  resizerFormat,
  resultDetails,
  sameOptions,
  settledPhase,
  updateRow,
  zipName,
  zipOffer,
} from "./state";

const JPG: ConvertOptions = { format: "jpeg", quality: 0.92 };
const PNG: ConvertOptions = { format: "png", quality: 0.92 };

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);
const converted = (options = JPG, size = 4, notes: Converted["notes"] = []): Phase => ({
  kind: "converted",
  options,
  result: { blob: new Blob([new Uint8Array(size)]), width: 4032, height: 3024, notes },
});
type Failed = Extract<Phase, { kind: "failed" }>;
const failed = (code: FailCode, detail = ""): Failed => ({
  kind: "failed",
  code,
  detail,
  format: "jpeg",
});
const row = (id: number, name: string, phase: Phase): Row => ({ id, file: file(name), phase });

describe("adding files", () => {
  it("lets HEIF extensions without a MIME type and the wrong formats through to the list", () => {
    for (const type of [".hif", ".heics", ".heic", ".jpg", ".png", ".webp", ".avif"]) {
      expect(ACCEPT).toContain(type);
    }
  });

  it("sorts by content: HEIC is ready, the rest is refused at once", () => {
    expect(initialPhase("heic")).toEqual({ kind: "ready" });
    expect(initialPhase("png")).toEqual(failed("not-heic", "png"));
    expect(initialPhase("other")).toEqual(failed("not-heic", "other"));
    expect(initialPhase(null)).toEqual(failed("read-failed"));
  });

  it("keeps the list at MAX_FILES and counts the files skipped", () => {
    const first = addRows([], [{ file: file("a.heic"), phase: { kind: "ready" } }], 1);
    expect(first.rows.map((r) => r.id)).toEqual([1]);
    const full = Array.from({ length: MAX_FILES + 2 }, (_, i) => ({
      file: file(`${i}.heic`),
      phase: { kind: "ready" } as const,
    }));
    const result = addRows(first.rows, full, 2);
    expect(result.rows).toHaveLength(MAX_FILES);
    expect(result.added).toHaveLength(MAX_FILES - 1);
    expect(result.skipped).toBe(3);
  });

  it("replaces one row's phase", () => {
    const rows = [row(1, "a.heic", { kind: "ready" }), row(2, "b.heic", { kind: "ready" })];
    expect(updateRow(rows, 2, { kind: "converting" }).map((r) => r.phase.kind)).toEqual([
      "ready",
      "converting",
    ]);
  });
});

describe("what Convert runs", () => {
  it("compares quality only for JPG", () => {
    expect(sameOptions(JPG, { format: "jpeg", quality: 0.92 })).toBe(true);
    expect(sameOptions(JPG, { format: "jpeg", quality: 0.8 })).toBe(false);
    expect(sameOptions(PNG, { format: "png", quality: 0.5 })).toBe(true);
    expect(sameOptions(JPG, PNG)).toBe(false);
  });

  it("runs ready, cancelled, retryable and re-optioned files; never refused or busy ones", () => {
    const retryable: FailCode[] = [
      "cancelled",
      "internal-error",
      "out-of-memory",
      "worker-crashed",
      "worker-unavailable",
      "decoder-unavailable",
      "encode-failed",
    ];
    const final: FailCode[] = [
      "not-heic",
      "read-failed",
      "damaged",
      "too-many-pixels",
      "canvas-unavailable",
      "too-large-for-browser",
    ];
    const rows: Row[] = [
      row(1, "ready.heic", { kind: "ready" }),
      row(2, "cancelled.heic", { kind: "cancelled" }),
      row(3, "queued.heic", { kind: "queued" }),
      row(4, "converting.heic", { kind: "converting" }),
      row(5, "same.heic", converted(JPG)),
      row(6, "png.heic", converted(PNG)),
      ...retryable.map((code, i) => row(10 + i, `${code}.heic`, failed(code))),
      ...final.map((code, i) => row(30 + i, `${code}.heic`, failed(code))),
    ];
    const ids = (options: ConvertOptions) => convertible(rows, options).map((r) => r.id);
    expect(ids(JPG)).toEqual([1, 2, 6, ...retryable.map((_, i) => 10 + i)]);
    expect(ids({ format: "jpeg", quality: 0.5 })).toEqual([
      1,
      2,
      5,
      6,
      ...retryable.map((_, i) => 10 + i),
    ]);
    expect(ids(PNG)).toEqual([1, 2, 5, ...retryable.map((_, i) => 10 + i)]);
  });

  it("labels Convert with the count, the format, or again for changed settings", () => {
    const ready = row(1, "a.heic", { kind: "ready" });
    const stale = row(2, "b.heic", converted(JPG));
    const stale2 = row(3, "c.heic", converted(JPG));
    expect(convertLabel([], "jpeg")).toBe("Convert to JPG");
    expect(convertLabel([], "png")).toBe("Convert to PNG");
    expect(convertLabel([ready], "jpeg")).toBe("Convert 1 file to JPG");
    expect(convertLabel([ready, stale], "png")).toBe("Convert 2 files to PNG");
    expect(convertLabel([stale], "png")).toBe("Convert 1 file again");
    expect(convertLabel([stale, stale2], "png")).toBe("Convert 2 files again");
  });

  it("marks a converted file stale when the options it was made with changed", () => {
    const done = row(1, "a.heic", converted(JPG));
    expect(isStale(done, JPG)).toBe(false);
    expect(isStale(done, PNG)).toBe(true);
    expect(isStale(done, { format: "jpeg", quality: 0.5 })).toBe(true);
    expect(isStale(row(2, "b.heic", converted(PNG)), { format: "png", quality: 0.5 })).toBe(false);
    expect(isStale(row(3, "c.heic", { kind: "ready" }), PNG)).toBe(false);
  });

  it("settles a batch item that ended without a value", () => {
    expect(settledPhase({ status: "cancelled" }, "png")).toEqual({ kind: "cancelled" });
    expect(settledPhase({ status: "failed", code: "cancelled", detail: "" }, "png")).toEqual({
      kind: "cancelled",
    });
    expect(settledPhase({ status: "failed", code: "damaged", detail: "x" }, "png")).toEqual({
      kind: "failed",
      code: "damaged",
      detail: "x",
      format: "png",
    });
  });
});

describe("download names and the ZIP", () => {
  it("swaps the extension, numbers collisions per format, and skips unconverted rows", () => {
    const rows = [
      row(1, "IMG_0001.HEIC", converted(JPG)),
      row(2, "img_0001.heic", converted(JPG)),
      row(3, "IMG_0001.heic", converted(PNG)),
      row(4, "waiting.heic", { kind: "ready" }),
      row(5, "Fotoğraf 1.heif", converted(JPG)),
    ];
    expect([...downloadNames(rows)].sort(([a], [b]) => a - b)).toEqual([
      [1, "IMG_0001.jpg"],
      [2, "img_0001 (2).jpg"],
      [3, "IMG_0001.png"],
      [5, "Fotoğraf 1.jpg"],
    ]);
    expect(convertedFiles(rows).map((f) => f.name)).toEqual([
      "IMG_0001.jpg",
      "img_0001 (2).jpg",
      "IMG_0001.png",
      "Fotoğraf 1.jpg",
    ]);
  });

  it("offers a ZIP from two converted files, within the ZIP limit", () => {
    expect(zipOffer([row(1, "a.heic", converted())])).toBe("none");
    expect(zipOffer([row(1, "a.heic", converted()), row(2, "b.heic", failed("damaged"))])).toBe(
      "none",
    );
    expect(zipOffer([row(1, "a.heic", converted()), row(2, "b.heic", converted())])).toBe("ready");
    const big = { size: ZIP_MAX_BYTES } as Blob;
    const huge: Phase = {
      kind: "converted",
      options: JPG,
      result: { blob: big, width: 1, height: 1, notes: [] },
    };
    expect(zipOffer([row(1, "a.heic", huge), row(2, "b.heic", converted())])).toBe("too-large");
  });

  it("names the ZIP after the one format, or as mixed", () => {
    const jpg = [row(1, "a.heic", converted(JPG)), row(2, "b.heic", converted(JPG))];
    expect(zipName(jpg)).toBe("heic-to-jpg.zip");
    expect(zipName([row(1, "a.heic", converted(PNG)), row(2, "b.heic", converted(PNG))])).toBe(
      "heic-to-png.zip",
    );
    expect(zipName([...jpg, row(3, "c.heic", converted(PNG))])).toBe("converted-images.zip");
    expect(zipName([...jpg, row(3, "c.heic", { kind: "ready" })])).toBe("heic-to-jpg.zip");
  });
});

describe("messages", () => {
  it("names the format of a wrong file and links only formats the resizer takes", () => {
    expect(errorMessage(failed("not-heic", "png"))).toBe(
      "This file is a PNG, not HEIC, so there's nothing to convert here.",
    );
    expect(errorMessage(failed("not-heic", "jpeg"))).toContain("This file is a JPG,");
    expect(errorMessage(failed("not-heic", "other"))).toBe(en["heic.error.not-heic.other"]);
    expect(resizerFormat(failed("not-heic", "webp"))).toBe("WebP");
    expect(resizerFormat(failed("not-heic", "jpeg"))).toBe("JPG");
    expect(resizerFormat(failed("not-heic", "other"))).toBeNull();
    expect(resizerFormat(failed("damaged"))).toBeNull();
    expect(resizerFormat({ kind: "ready" })).toBeNull();
    expect(en["heic.error.not-heic.linked"]).toBe(
      "This file is a {format}, not HEIC. Use the {link} to convert it.",
    );
  });

  it("has a specific message for every other failure code", () => {
    const codes: Exclude<FailCode, "not-heic">[] = [
      "read-failed",
      "damaged",
      "too-many-pixels",
      "canvas-unavailable",
      "too-large-for-browser",
      "decoder-unavailable",
      "encode-failed",
      "cancelled",
      "internal-error",
      "out-of-memory",
      "worker-crashed",
      "worker-unavailable",
    ];
    const messages = codes.map((code) => errorMessage(failed(code)));
    expect(new Set(messages).size).toBe(codes.length);
    for (const message of messages) expect(message).not.toMatch(/[{}]|^$/);
    expect(errorMessage(failed("too-many-pixels"))).toBe(
      "This photo is over 50 megapixels, the largest this tool converts.",
    );
    expect(errorMessage({ ...failed("encode-failed"), format: "png" })).toBe(
      "The photo couldn't be saved as PNG. Try again, or choose the other format.",
    );
  });

  it("gets the multi-image note only from 2 images up, so its count is always 2 or more", () => {
    const srgb = { space: "srgb", hdr: false } as const;
    expect(notesFor(1, srgb)).toEqual([]);
    expect(notesFor(0, srgb)).toEqual([]);
    expect(notesFor(2, srgb)).toEqual([{ kind: "multi-image", images: 2 }]);
    for (const images of [2, 3, 4, 50]) {
      const [note] = notesFor(images, srgb);
      expect(note?.kind === "multi-image" && note.images).toBeGreaterThanOrEqual(2);
    }
    expect(noteMessage({ kind: "multi-image", images: 2 })).toBe(
      "Contains 2 images: only the main one was converted.",
    );
  });

  it("explains every note, each with its lead words", () => {
    expect(noteMessage({ kind: "multi-image", images: 4 })).toBe(
      "Contains 4 images: only the main one was converted.",
    );
    expect(noteMessage({ kind: "may-look-different", reason: "hdr" })).toBe(
      "HDR photo: colors may look different.",
    );
    expect(noteMessage({ kind: "may-look-different", reason: "colour-space" })).toBe(
      "Unusual color space: colors may look different.",
    );
  });

  it("describes a result as original → output, and in words for screen readers", () => {
    const phase = converted(JPG, 1_800_000);
    if (phase.kind !== "converted") throw new Error("unreachable");
    expect(resultDetails(2_400_000, phase.result)).toEqual({
      text: "4032 × 3024 px · 2.4 MB → 1.8 MB",
      spoken: "4032 by 3024 pixels, 2.4 MB before, 1.8 MB after.",
    });
  });

  it("states the output notice for the chosen format", () => {
    expect(en["heic.notice.jpeg"]).toBe("Converted JPGs don't keep camera or location data.");
    expect(en["heic.notice.png"]).toBe("Converted PNGs don't keep camera or location data.");
  });

  it("announces refused files and batch progress", () => {
    expect(notHeicMessage(0)).toBe("");
    expect(notHeicMessage(1)).toBe("1 file isn't a HEIC photo and won't be converted.");
    expect(notHeicMessage(3)).toBe("3 files aren't HEIC photos and won't be converted.");
    const base = { type: "progress", total: 5, announce: true } as const;
    expect(progressMessage({ ...base, succeeded: 1, failed: 1, cancelled: 0, final: false })).toBe(
      "Converting: 2 of 5 files done.",
    );
    expect(progressMessage({ ...base, succeeded: 1, failed: 0, cancelled: 0, final: true })).toBe(
      "Converted 1 file.",
    );
    expect(progressMessage({ ...base, succeeded: 2, failed: 2, cancelled: 1, final: true })).toBe(
      "Converted 2 files. 2 files couldn't be converted. Canceled: 1.",
    );
  });
});
