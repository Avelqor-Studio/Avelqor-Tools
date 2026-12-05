/// <reference types="node" />
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readMetadata } from "../../lib/image/metadata/read";
import type { StripMetadataResult } from "../../lib/image/metadata/strip";
import { ascii, concat, JFIF, jpeg, segment } from "../../lib/image/metadata/test-builders";
import { verifyClean } from "../../lib/image/metadata/verify";
import { cleanBytes, HEAD_BYTES, readInput, scanBytes } from "./pipeline";

const load = (name: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));
const heic = concat([0, 0, 0, 20], ascii("ftypheic"), [0, 0, 0, 0], ascii("mif1"));

describe("scanBytes", () => {
  it("summarises each fixture", () => {
    for (const name of ["jpeg-c2pa.jpg", "png-c2pa.png", "png-exif-xmp-icc.png"]) {
      const result = scanBytes(load(name));
      expect(result.ok).toBe(true);
    }
  });

  it("names HEIC and other formats", () => {
    expect(scanBytes(heic)).toMatchObject({ ok: false, code: "heic" });
    expect(scanBytes(ascii("GIF89a"))).toMatchObject({ ok: false, code: "unsupported-format" });
    expect(scanBytes(new Uint8Array(0))).toMatchObject({ ok: false, code: "unsupported-format" });
  });

  it("summarises an incomplete file and says so", () => {
    const result = scanBytes(load("jpeg-c2pa.jpg").subarray(0, 2000));
    expect(result.ok && result.value.complete).toBe(false);
  });
});

describe("cleanBytes", () => {
  it.each([
    ["jpeg-c2pa.jpg", "image/jpeg"],
    ["png-c2pa.png", "image/png"],
    ["png-exif-xmp-icc.png", "image/png"],
    ["webp-exif-xmp-icc.webp", "image/webp"],
  ])("cleans and verifies %s", (name, type) => {
    const input = load(name);
    const result = cleanBytes(input);
    if (!result.ok) throw new Error(`${result.code}: ${result.detail}`);
    expect(result.value.type).toBe(type);
    expect(result.value.removedBytes).toBe(input.byteLength - result.value.bytes.byteLength);
    expect(verifyClean(readMetadata(result.value.bytes))).toEqual({ ok: true });
    expect(result.value.after.gps).toBeNull();
    expect(result.value.bytes.buffer).toBeInstanceOf(ArrayBuffer);
  });

  it("reports the colour profile it keeps", () => {
    const result = cleanBytes(load("png-exif-xmp-icc.png"));
    expect(result.ok && result.value.after.icc).toBe(true);
  });

  it("passes refusals through with their codes", () => {
    expect(cleanBytes(load("jpeg-c2pa.jpg").subarray(0, 1000))).toMatchObject({
      ok: false,
      code: "unreadable",
    });
    expect(cleanBytes(heic)).toMatchObject({ ok: false, code: "heic" });
    // 0xC8 (JPG, reserved) is outside the JPEG allowlist: refused, never dropped.
    const odd = jpeg([JFIF, segment(0xc8, [1, 2, 3])]);
    expect(cleanBytes(odd)).toMatchObject({ ok: false, code: "unsupported-marker" });
  });

  it("blocks output that fails verification, naming what is left", () => {
    // A stripper that returns its input unchanged: verification must catch it.
    const input = load("png-exif-xmp-icc.png");
    const leaky = (bytes: Uint8Array): StripMetadataResult => ({
      ok: true,
      bytes,
      removed: [],
      removedBytes: 0,
      orientation: { input: null, written: null, source: "none" },
    });
    const result = cleanBytes(input, leaky);
    expect(result).toMatchObject({ ok: false, code: "verification-failed" });
    expect(!result.ok && result.detail.split(",")).toEqual(
      expect.arrayContaining(["exif", "gps", "thumbnail", "xmp", "comment", "png-time"]),
    );
  });

  it("blocks unreadable output", () => {
    const broken = (): StripMetadataResult => ({
      ok: true,
      bytes: ascii("not an image"),
      removed: [],
      removedBytes: 0,
      orientation: { input: null, written: null, source: "none" },
    });
    expect(cleanBytes(load("png-c2pa.png"), broken)).toMatchObject({
      ok: false,
      code: "verification-failed",
      detail: "incomplete",
    });
  });
});

describe("readInput", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads a JPEG's head, then the whole file once", async () => {
    const data = load("jpeg-c2pa.jpg");
    const file = new File([data], "photo.jpg");
    const full = vi.spyOn(file, "arrayBuffer");
    const slice = vi.spyOn(file, "slice");
    const input = await readInput(file);
    expect(input.ok && Buffer.from(input.value).equals(data)).toBe(true);
    expect(slice).toHaveBeenCalledExactlyOnceWith(0, HEAD_BYTES);
    expect(full).toHaveBeenCalledTimes(1);
  });

  it("does not read a file of HEAD_BYTES or less twice", async () => {
    const data = load("webp-exif-xmp-icc.webp").subarray(0, HEAD_BYTES);
    const file = new File([data], "small.webp");
    const full = vi.spyOn(file, "arrayBuffer");
    const input = await readInput(file);
    expect(input.ok && input.value).toEqual(data);
    expect(full).not.toHaveBeenCalled();
  });

  it("refuses HEIC and unknown formats without reading the rest", async () => {
    for (const [data, code] of [
      [concat(heic, new Uint8Array(10_000)), "heic"],
      [concat(ascii("GIF89a"), new Uint8Array(10_000)), "unsupported-format"],
    ] as const) {
      const file = new File([data], "x");
      const full = vi.spyOn(file, "arrayBuffer").mockRejectedValue(new Error("full read"));
      expect(await readInput(file)).toMatchObject({ ok: false, code });
      expect(full).not.toHaveBeenCalled();
    }
  });

  it("refuses an oversized file without reading the rest", async () => {
    const head = new File([load("jpeg-c2pa.jpg").subarray(0, HEAD_BYTES)], "head.jpg");
    const arrayBuffer = vi.fn(() => Promise.reject(new Error("full read")));
    const huge = { size: 300 * 1024 * 1024, slice: () => head, arrayBuffer } as unknown as Blob;
    expect(await readInput(huge)).toMatchObject({ ok: false, code: "too-large" });
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it("reports read-failed when the head or the whole file can't be read", async () => {
    const gone = new File([load("jpeg-c2pa.jpg")], "gone.jpg");
    vi.spyOn(gone, "arrayBuffer").mockRejectedValue(new DOMException("gone", "NotReadableError"));
    expect(await readInput(gone)).toMatchObject({ ok: false, code: "read-failed" });
    const broken = new Blob([]);
    vi.spyOn(broken, "slice").mockReturnValue({
      arrayBuffer: () => Promise.reject(new Error("gone")),
    } as unknown as Blob);
    expect(await readInput(broken)).toMatchObject({ ok: false, code: "read-failed" });
  });
});
