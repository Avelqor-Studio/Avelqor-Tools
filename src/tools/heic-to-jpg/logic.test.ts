import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OPTIONS,
  HEAD_BYTES,
  headKind,
  inputKind,
  normalizeOptions,
  notHeicKind,
  OUTPUT,
  QUALITY_MAX,
  QUALITY_MIN,
  readInput,
} from "./logic";
import { fixture } from "./test-libheif";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("HEIC to JPG options", () => {
  it("default to JPG at quality 0.92", () => {
    expect(DEFAULT_OPTIONS).toEqual({ format: "jpeg", quality: 0.92 });
    expect(normalizeOptions({})).toEqual(DEFAULT_OPTIONS);
  });

  it("clamp quality to 0.5–1.0 and round it to two decimals", () => {
    expect([QUALITY_MIN, QUALITY_MAX]).toEqual([0.5, 1]);
    expect(normalizeOptions({ quality: 0.2 }).quality).toBe(0.5);
    expect(normalizeOptions({ quality: 1.5 }).quality).toBe(1);
    expect(normalizeOptions({ quality: 0.756 }).quality).toBe(0.76);
    expect(normalizeOptions({ quality: 0.5 }).quality).toBe(0.5);
  });

  it("fall back to the default for a missing or invalid quality and an unknown format", () => {
    expect(normalizeOptions({ quality: Number.NaN }).quality).toBe(0.92);
    expect(normalizeOptions({ quality: "0.7" }).quality).toBe(0.92);
    expect(normalizeOptions({ quality: Number.POSITIVE_INFINITY }).quality).toBe(0.92);
    expect(normalizeOptions({ format: "webp" }).format).toBe("jpeg");
    expect(normalizeOptions({ format: "png", quality: 0.8 })).toEqual({
      format: "png",
      quality: 0.8,
    });
  });

  it("map formats to MIME types and extensions", () => {
    expect(OUTPUT.jpeg).toEqual({ type: "image/jpeg", extension: "jpg" });
    expect(OUTPUT.png).toEqual({ type: "image/png", extension: "png" });
  });
});

describe("readInput (by signature, not by name)", () => {
  it("accepts HEIC whatever its name and reads it whole", async () => {
    const data = fixture("heic-with-jpg-extension.jpg");
    const input = await readInput(new File([data], "photo.jpg", { type: "image/jpeg" }));
    expect(input).toMatchObject({ ok: true });
    expect(input.ok && input.value.byteLength).toBe(data.byteLength);
  });

  it("refuses a JPEG named .heic from its first HEAD_BYTES", async () => {
    const file = new File([fixture("jpeg-with-heic-extension.heic")], "photo.heic");
    const slice = vi.spyOn(file, "slice");
    const full = vi.spyOn(file, "arrayBuffer");
    expect(await readInput(file)).toEqual({ ok: false, code: "not-heic", detail: "jpeg" });
    expect(slice).toHaveBeenCalledExactlyOnceWith(0, HEAD_BYTES);
    expect(full).not.toHaveBeenCalled();
  });

  it("reports a file that can't be read as read-failed", async () => {
    const file = new File([fixture("orientation-1.heic")], "gone.heic");
    vi.spyOn(file, "slice").mockReturnValue({
      arrayBuffer: () => Promise.reject(new DOMException("gone", "NotReadableError")),
    } as unknown as Blob);
    expect(await readInput(file)).toMatchObject({ ok: false, code: "read-failed" });
  });

  it("reports read-failed when the whole-file read fails after the head was read", async () => {
    const file = new File([fixture("orientation-1.heic")], "moved.heic");
    vi.spyOn(file, "arrayBuffer").mockRejectedValue(new DOMException("moved", "NotReadableError"));
    expect(await readInput(file)).toMatchObject({ ok: false, code: "read-failed" });
  });
});

describe("inputKind (the format named in the wrong-format message)", () => {
  const synthetic = (name: string) =>
    new Uint8Array(readFileSync(`tests/fixtures/images/synthetic/${name}`));

  it("tells HEIC from the formats the resizer takes and from everything else", () => {
    expect(inputKind(fixture("orientation-1.heic"))).toBe("heic");
    expect(inputKind(fixture("heic-with-jpg-extension.jpg"))).toBe("heic");
    expect(inputKind(fixture("camera-style-10bit-422.hif"))).toBe("heic");
    expect(inputKind(fixture("jpeg-with-heic-extension.heic"))).toBe("jpeg");
    expect(inputKind(synthetic("png-c2pa.png"))).toBe("png");
    expect(inputKind(synthetic("webp-exif-xmp-icc.webp"))).toBe("webp");
    expect(inputKind(fixture("av1-image.avif"))).toBe("other");
    expect(inputKind(fixture("broken-ftyp.heic"))).toBe("other");
    expect(inputKind(new TextEncoder().encode("GIF89a"))).toBe("other");
  });

  it("reads only the first HEAD_BYTES, and null when the file can't be read", async () => {
    const file = new File([fixture("orientation-1.heic")], "a.heic");
    const slice = vi.spyOn(file, "slice");
    expect(await headKind(file)).toBe("heic");
    expect(slice).toHaveBeenCalledExactlyOnceWith(0, HEAD_BYTES);
    vi.spyOn(file, "slice").mockReturnValue({
      arrayBuffer: () => Promise.reject(new DOMException("gone", "NotReadableError")),
    } as unknown as Blob);
    expect(await headKind(file)).toBeNull();
  });

  it("puts the kind in the not-heic detail and reads it back", async () => {
    const png = new File([synthetic("png-c2pa.png")], "photo.heic");
    expect(await readInput(png)).toEqual({ ok: false, code: "not-heic", detail: "png" });
    expect(notHeicKind("png")).toBe("png");
    expect(notHeicKind("webp")).toBe("webp");
    expect(notHeicKind("other")).toBe("other");
    expect(notHeicKind("not a HEIF/HEVC file")).toBe("other");
  });
});
