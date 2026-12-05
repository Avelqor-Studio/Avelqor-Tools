/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Processed } from "../../lib/image/pipeline";
import { keepSize, outputOf } from "./pipeline";
import { matchingPage, PICKER_ACCEPT, PRESETS } from "./presets";
import {
  DEFAULT_SVG,
  errorMessage,
  formatList,
  initialPhase,
  isStale,
  noteMessage,
  outputs,
  type Phase,
  pairName,
  progressMessage,
  type Row,
  resultDetails,
  runLabel,
  runnable,
  wrongInputLink,
  zipName,
  zipOffer,
} from "./state";

const read = (name: string) => readFileSync(`tests/fixtures/images/converters/${name}`);
const fixture = (name: string, as = name) => new File([read(name)], as);
const yes = async () => true;
const no = async () => false;
const JPG = outputOf("jpeg", 0.92);
const KEY = { output: JPG, svg: DEFAULT_SVG, icoSizes: [16, 32, 48] };
const phaseOf = async (...args: Parameters<typeof initialPhase>) =>
  (await initialPhase(...args)).phase;

const result = (format: Processed["format"], bytes = 10): Processed => ({
  blob: new Blob([new Uint8Array(bytes)]),
  width: 160,
  height: 120,
  source: { width: 160, height: 120 },
  input: "png",
  format,
  notes: [],
});

const row = (id: number, name: string, phase: Phase): Row => ({
  id,
  file: new File([new Uint8Array(2048)], name),
  phase,
});

type Failed = Extract<Phase, { kind: "failed" }>;

describe("presets and links", () => {
  it("keeps the source size and clamps quality", () => {
    expect(keepSize({ width: 7, height: 3 }, {})).toEqual({
      ok: true,
      value: { width: 7, height: 3, crop: null, upscaled: false },
    });
    expect(outputOf("jpeg", 0.2)).toEqual({ format: "jpeg", quality: 0.5 });
    expect(outputOf("webp", 0.876)).toEqual({ format: "webp", quality: 0.88 });
  });

  it("takes every converter input in the picker, never HEIC", () => {
    for (const type of [".png", ".jpeg", "image/webp", ".gif", ".bmp", ".avif", ".tif", ".svg"]) {
      expect(PICKER_ACCEPT).toContain(type);
    }
    expect(PICKER_ACCEPT.join()).not.toMatch(/heic|heif/);
  });

  it("sends a wrong file to the pair page with the same output, else the hub", () => {
    expect(matchingPage("webp", PRESETS["png-to-jpg"])).toBe("webp-to-jpg");
    expect(matchingPage("avif", PRESETS["webp-to-png"])).toBe("avif-to-png");
    expect(matchingPage("jpeg", PRESETS["webp-to-png"])).toBe("jpg-to-png");
    expect(matchingPage("gif", PRESETS["png-to-jpg"])).toBe("image-converter");
    expect(matchingPage("png", PRESETS["avif-to-png"])).toBe("image-converter");
    expect(matchingPage("tiff", PRESETS["png-to-jpg"])).toBe("tiff-to-jpg");
    expect(matchingPage("ico", PRESETS["image-converter"])).toBeNull();
  });
});

describe("initialPhase", () => {
  it("takes the page's formats by content, whatever the name", async () => {
    const png = fixture("png-alpha-text.png", "x.jpg");
    expect(await initialPhase(png, PRESETS["png-to-jpg"], yes)).toEqual({
      phase: { kind: "ready" },
    });
  });

  it("refuses other formats, the output format itself, HEIC and non-images", async () => {
    const preset = PRESETS["png-to-jpg"];
    expect(await phaseOf(fixture("webp-alpha-exif.webp"), preset, yes)).toMatchObject({
      kind: "failed",
      code: "wrong-input",
      detail: "webp",
      key: null,
    });
    expect(await phaseOf(fixture("jpeg-exif-gps.jpg"), preset, yes)).toMatchObject({
      code: "already-output",
      detail: "jpeg",
    });
    const ftyp = new TextEncoder().encode("ftypheic");
    const heic = new File([new Uint8Array([0, 0, 0, 16, ...ftyp, 0, 0, 0, 0])], "a.heic");
    expect(await phaseOf(heic, preset, yes)).toMatchObject({ code: "heic-unsupported" });
    expect(await phaseOf(new File(["hello"], "a.png"), preset, yes)).toMatchObject({
      code: "wrong-input",
      detail: "other",
    });
  });

  it("refuses AVIF where the browser can't decode it, asking only for AVIF files", async () => {
    let asked = 0;
    const probe = async () => {
      asked++;
      return false;
    };
    const avif = fixture("avif-alpha-exif.avif");
    expect(await phaseOf(avif, PRESETS["avif-to-jpg"], probe)).toMatchObject({
      code: "avif-unsupported",
    });
    const gif = fixture("gif-still.gif");
    expect(await phaseOf(gif, PRESETS["image-converter"], probe)).toEqual({ kind: "ready" });
    expect(asked).toBe(1);
    expect(await phaseOf(avif, PRESETS["avif-to-jpg"], yes)).toEqual({ kind: "ready" });
    expect(await phaseOf(avif, PRESETS["avif-to-png"], no)).toMatchObject({ kind: "failed" });
  });

  it("reads an SVG's own size when it is added", async () => {
    const svg = (text: string) => new File([text], "logo.svg");
    const preset = PRESETS["svg-to-png"];
    expect(await initialPhase(svg('<svg width="2in" height="1in"/>'), preset, yes)).toEqual({
      phase: { kind: "ready" },
      svg: { width: 192, height: 96 },
    });
    expect(await initialPhase(svg("<svg/>"), preset, yes)).toEqual({
      phase: { kind: "ready" },
      svg: null,
    });
  });
});

describe("rows", () => {
  it("runs ready, cancelled and retryable rows, and converted rows with other options", () => {
    const at80 = outputOf("jpeg", 0.8);
    const rows = [
      row(1, "a.png", { kind: "ready" }),
      row(2, "b.png", { kind: "converted", results: [result("jpeg")], key: KEY }),
      row(3, "c.png", {
        kind: "converted",
        results: [result("jpeg")],
        key: { ...KEY, output: at80 },
      }),
      row(4, "d.png", { kind: "failed", code: "wrong-input", detail: "webp", key: null }),
      row(5, "e.png", { kind: "failed", code: "worker-crashed", detail: "", key: KEY }),
      row(6, "f.png", { kind: "failed", code: "damaged", detail: "", key: KEY }),
    ];
    expect(runnable(rows, KEY).map((r) => r.id)).toEqual([1, 3, 5]);
    expect(runLabel(runnable(rows, KEY))).toBe("Convert 3 images");
    expect(runLabel(rows.slice(1, 2))).toBe("Convert 1 image again");
  });

  it("re-runs only SVG rows when the SVG size changes", () => {
    const wide = { ...KEY, svg: { mode: "width" as const, width: 512 } };
    const png = row(1, "a.png", { kind: "converted", results: [result("png")], key: KEY });
    const svg = {
      ...row(2, "b.svg", { kind: "converted", results: [result("png")], key: KEY }),
      svg: null,
    };
    expect(runnable([png, svg], wide).map((r) => r.id)).toEqual([2]);
    expect(isStale(png, wide)).toBe(false);
    expect(isStale(svg, wide)).toBe(true);
  });

  it("names outputs after the original, pages and collisions included", () => {
    const rows = [
      row(1, "photo.png", { kind: "converted", results: [result("jpeg")], key: KEY }),
      row(2, "photo.webp", { kind: "converted", results: [result("jpeg")], key: KEY }),
      row(3, "scan.tiff", {
        kind: "converted",
        results: [result("jpeg"), result("jpeg")],
        key: KEY,
      }),
    ];
    expect(outputs(rows).map((o) => o.name)).toEqual([
      "photo.jpg",
      "photo (2).jpg",
      "scan-page-1.jpg",
      "scan-page-2.jpg",
    ]);
    expect(zipOffer(rows)).toBe("ready");
    expect(zipOffer(rows.slice(0, 1))).toBe("none");
    expect(zipName("png-to-jpg")).toBe("png-to-jpg.zip");
    expect(zipName("image-converter")).toBe("converted-images.zip");
  });
});

describe("messages", () => {
  it("names formats and pairs", () => {
    expect(formatList(["png", "jpeg"])).toBe("PNG or JPG");
    expect(pairName("webp-to-jpg")).toBe("WebP to JPG");
    expect(pairName("image-converter")).toBe("Image converter");
  });

  it("links a wrong file to a live page only", () => {
    const phase: Failed = { kind: "failed", code: "wrong-input", detail: "webp", key: null };
    const preset = PRESETS["png-to-jpg"];
    expect(wrongInputLink(phase, preset, {})).toBeNull();
    expect(wrongInputLink(phase, preset, { "webp-to-jpg": "/webp-to-jpg/" })).toEqual({
      page: "webp-to-jpg",
      href: "/webp-to-jpg/",
    });
    expect(errorMessage(phase)).toBe("This file is in WebP format, so this page can't convert it.");
  });

  it("words every refusal and the encoder failures with the run's format", () => {
    const fail = (code: Failed["code"], detail = "", output = JPG) =>
      errorMessage({ kind: "failed", code, detail, key: { ...KEY, output } });
    expect(fail("already-output", "jpeg")).toBe("This file is already in JPG format.");
    expect(fail("wrong-input", "other")).toBe("This file isn't an image this page can read.");
    expect(fail("encode-unavailable", "", outputOf("webp", 0.9))).toBe(
      "This browser can't save WebP files.",
    );
    expect(fail("too-many-pixels")).toBe(
      "This image is over 50 megapixels, the largest this tool converts.",
    );
    expect(fail("svg-no-size")).toBe("This SVG has no size of its own. Choose a width in pixels.");
    expect(fail("svg-too-large")).toBe(
      "At this size the image would be over 50 megapixels or 8,192 pixels on a side. Choose a smaller size.",
    );
  });

  it("states the result, notes and progress", () => {
    const details = resultDetails(2_400_000, result("jpeg", 380_000));
    expect(details.heading).toBe("Converted to JPG");
    expect(details.text).toBe("160 × 120 px · 2.4 MB → 380 kB");
    expect(noteMessage("first-frame", result("png"))).toBe(
      "Animated image: only its first frame is kept.",
    );
    const final = {
      type: "progress" as const,
      succeeded: 2,
      failed: 1,
      cancelled: 0,
      total: 3,
      final: true,
      announce: true,
    };
    expect(progressMessage(final)).toBe("Converted 2 images. 1 image couldn't be converted.");
  });
});
