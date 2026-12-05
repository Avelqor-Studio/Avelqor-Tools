import { describe, expect, it } from "vitest";
import type { Processed } from "../../lib/image/pipeline";
import { jpegHead, pngHead } from "../../lib/image/test-env";
import {
  DEFAULT_FORM,
  downloadNames,
  errorMessage,
  type Form,
  fieldError,
  initialPhase,
  isStale,
  noteMessage,
  presetIndex,
  progressMessage,
  type Row,
  type RunKey,
  resultDetails,
  runLabel,
  runnable,
  settingsOf,
  zipOffer,
} from "./state";

const form = (patch: Partial<Form>): Form => ({ ...DEFAULT_FORM, ...patch });
const KEY: RunKey = {
  settings: { mode: "percent", percent: 50 },
  output: { format: "same", quality: 0.92 },
};
const OTHER: RunKey = { ...KEY, output: { format: "png", quality: 0.92 } };

const result = (
  width: number,
  height: number,
  format: Processed["format"] = "jpeg",
): Processed => ({
  blob: new Blob([new Uint8Array(100)]),
  width,
  height,
  source: { width: 4032, height: 3024 },
  input: "jpeg",
  format,
  notes: [],
});
const resized = (id: number, name: string, r = result(1920, 1440)): Row => ({
  id,
  file: new File([], name),
  phase: { kind: "resized", result: r, key: KEY },
});

describe("settingsOf", () => {
  it("uses the side typed last with the lock on", () => {
    expect(settingsOf(form({ width: 800 }))).toEqual({
      mode: "pixels",
      lock: true,
      side: "width",
      size: 800,
    });
    expect(settingsOf(form({ side: "height", height: 600 }))).toEqual({
      mode: "pixels",
      lock: true,
      side: "height",
      size: 600,
    });
  });

  it("needs both sides without the lock and in the box modes", () => {
    expect(settingsOf(form({ lock: false, width: 800 }))).toBeNull();
    expect(settingsOf(form({ lock: false, width: 800, height: 600 }))).toEqual({
      mode: "pixels",
      lock: false,
      width: 800,
      height: 600,
    });
    expect(settingsOf(form({ mode: "fill", width: 10, height: 20 }))).toEqual({
      mode: "fill",
      width: 10,
      height: 20,
    });
  });

  it("refuses empty and out-of-range values", () => {
    expect(settingsOf(form({ mode: "percent", percent: null }))).toBeNull();
    expect(settingsOf(form({ mode: "percent", percent: 1001 }))).toBeNull();
    expect(settingsOf(form({ width: 2.5 }))).toBeNull();
    expect(settingsOf(form({ mode: "fit", width: 0, height: 10 }))).toBeNull();
  });
});

describe("fieldError", () => {
  it("says nothing for an empty field and names the bounds otherwise", () => {
    expect(fieldError("side", null)).toBeUndefined();
    expect(fieldError("side", 30_000)).toBeUndefined();
    expect(fieldError("side", 30_001)).toBe("Enter a whole number from 1 to 30,000.");
    expect(fieldError("percent", 0)).toBe("Enter a whole number from 1 to 1,000.");
  });
});

describe("presetIndex", () => {
  it("finds the preset the width and height match", () => {
    const presets = [
      { label: "HD", width: 1280, height: 720 },
      { label: "Full HD", width: 1920, height: 1080 },
    ];
    expect(presetIndex(presets, form({ width: 1920, height: 1080 }))).toBe(1);
    expect(presetIndex(presets, form({ width: 1920, height: 1081 }))).toBe(-1);
  });
});

describe("initialPhase", () => {
  it("sorts files by their first bytes", async () => {
    expect(await initialPhase(new Blob([jpegHead(10, 10)]))).toEqual({ kind: "ready" });
    expect(await initialPhase(new Blob([pngHead(10, 10)]))).toEqual({ kind: "ready" });
    const heic = new Uint8Array(24);
    heic.set([0, 0, 0, 20, ...new TextEncoder().encode("ftypheic")]);
    heic.set(new TextEncoder().encode("mif1"), 16);
    expect(await initialPhase(new Blob([heic]))).toMatchObject({ code: "heic-unsupported" });
    expect(await initialPhase(new Blob(["GIF89a"]))).toMatchObject({
      code: "unsupported-format",
      key: null,
    });
  });
});

describe("rows", () => {
  const ready: Row = { id: 1, file: new File([], "a.jpg"), phase: { kind: "ready" } };
  const refused: Row = {
    id: 2,
    file: new File([], "b.gif"),
    phase: { kind: "failed", code: "unsupported-format", detail: "other", key: null },
  };
  const tooLarge: Row = {
    id: 3,
    file: new File([], "c.jpg"),
    phase: { kind: "failed", code: "output-too-large", detail: "", key: KEY },
  };

  it("runs new, retryable and changed rows, never add-time refusals", () => {
    const done = resized(4, "d.jpg");
    expect(runnable([ready, refused, tooLarge, done], KEY).map((row) => row.id)).toEqual([1]);
    expect(runnable([ready, refused, tooLarge, done], OTHER).map((row) => row.id)).toEqual([
      1, 3, 4,
    ]);
    expect(isStale(done, OTHER)).toBe(true);
    expect(isStale(done, KEY)).toBe(false);
  });

  it("labels the button by what it runs", () => {
    expect(runLabel([])).toBe("Resize images");
    expect(runLabel([ready])).toBe("Resize 1 image");
    expect(runLabel([ready, ready])).toBe("Resize 2 images");
    expect(runLabel([resized(4, "d.jpg")])).toBe("Resize 1 image again");
  });

  it("names downloads with the new size and output extension, unique", () => {
    const names = downloadNames([
      resized(1, "photo.jpeg"),
      resized(2, "photo.jpeg"),
      resized(3, "logo.png", result(64, 64, "png")),
      resized(4, "no-extension"),
    ]);
    expect([...names.values()]).toEqual([
      "photo-1920x1440.jpg",
      "photo-1920x1440 (2).jpg",
      "logo-64x64.png",
      "no-extension-1920x1440.jpg",
    ]);
  });

  it("offers the ZIP from two resized files", () => {
    expect(zipOffer([resized(1, "a.jpg")])).toBe("none");
    expect(zipOffer([resized(1, "a.jpg"), resized(2, "b.jpg")])).toBe("ready");
  });
});

describe("messages", () => {
  it("names the chosen format in encoder errors and the limits in size errors", () => {
    expect(
      errorMessage({
        kind: "failed",
        code: "encode-unavailable",
        detail: "",
        key: { ...KEY, output: { format: "webp", quality: 0.9 } },
      }),
    ).toBe("This browser can't save WebP files. Choose another format.");
    expect(errorMessage({ kind: "failed", code: "output-too-large", detail: "", key: KEY })).toBe(
      "The new size would be over 50 megapixels or 30,000 pixels on a side. Choose a smaller size.",
    );
  });

  it("explains each note", () => {
    expect(noteMessage("format-changed", "png")).toBe(
      "This browser can't save WebP, so it was saved as PNG.",
    );
    expect(noteMessage("upscaled", "jpeg")).toBe(
      "Enlarged: making an image larger doesn't add detail.",
    );
  });

  it("writes the before → after line and its spoken form", () => {
    const details = resultDetails(2_400_000, result(1920, 1440));
    expect(details.heading).toBe("Resized to 1920 × 1440 px");
    expect(details.text).toBe("4032 × 3024 px → 1920 × 1440 px · 2.4 MB → 100 bytes · JPG");
    expect(details.spoken).toBe(
      "From 4032 by 3024 pixels to 1920 by 1440 pixels, 2.4 MB before, 100 bytes after, saved as JPG.",
    );
  });

  it("announces progress and the outcome", () => {
    const base = { type: "progress", announce: true, total: 3 } as const;
    expect(progressMessage({ ...base, succeeded: 1, failed: 0, cancelled: 0, final: false })).toBe(
      "Resizing: 1 of 3 images done.",
    );
    expect(progressMessage({ ...base, succeeded: 2, failed: 1, cancelled: 0, final: true })).toBe(
      "Resized 2 images. 1 image couldn't be resized.",
    );
  });
});
