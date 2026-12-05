import { describe, expect, it } from "vitest";
import { MAX_NAME_BYTES, outputNames } from "./names";

const bytes = (text: string) => new TextEncoder().encode(text).length;

describe("outputNames", () => {
  it("keeps the original name, case and extension", () => {
    expect(outputNames(["IMG_0001.JPG", "photo.jpeg", "scan.final.png"])).toEqual([
      "IMG_0001.JPG",
      "photo.jpeg",
      "scan.final.png",
    ]);
  });

  it("replaces the last extension when asked", () => {
    expect(
      outputNames(["IMG_0001.HEIC", "a.tar.heif", "noext", ".hidden"], { extension: "jpg" }),
    ).toEqual(["IMG_0001.jpg", "a.tar.jpg", "noext.jpg", "hidden.jpg"]);
  });

  it("treats a 'extension' with spaces or over 16 bytes as part of the name", () => {
    expect(
      outputNames(["Screenshot 10.00 PM", `a.${"x".repeat(17)}`], { extension: "png" }),
    ).toEqual(["Screenshot 10.00 PM.png", `a.${"x".repeat(17)}.png`]);
  });

  it("numbers collisions ` (2)`, ` (3)` before the extension", () => {
    expect(outputNames(["a.jpg", "a.jpg", "a.jpg", "b"])).toEqual([
      "a.jpg",
      "a (2).jpg",
      "a (3).jpg",
      "b",
    ]);
    expect(outputNames(["x.heic", "x.HEIF"], { extension: "jpg" })).toEqual(["x.jpg", "x (2).jpg"]);
  });

  it("compares case-insensitively and keeps the first spelling", () => {
    expect(outputNames(["Photo.JPG", "photo.jpg", "PHOTO.jpg"])).toEqual([
      "Photo.JPG",
      "photo (2).jpg",
      "PHOTO (3).jpg",
    ]);
  });

  it("never takes another input's own name as a suffix", () => {
    expect(outputNames(["a.jpg", "a.jpg", "a (2).jpg"])).toEqual([
      "a.jpg",
      "a (3).jpg",
      "a (2).jpg",
    ]);
  });

  it("treats NFC and NFD spellings as one name but keeps each as given", () => {
    const composed = "café.png";
    const decomposed = "café.png";
    expect(outputNames([composed, decomposed])).toEqual([composed, "café (2).png"]);
  });

  it("keeps Turkish and Arabic names intact", () => {
    const names = ["İstanbul-ğüşçıö.jpg", "صورة العائلة.png", "IŞIK.webp", "ışık.webp"];
    // Upper-casing maps ı to I, so "ışık" collides with "IŞIK": a harmless extra suffix, never an
    // overwrite.
    expect(outputNames(names)).toEqual([
      "İstanbul-ğüşçıö.jpg",
      "صورة العائلة.png",
      "IŞIK.webp",
      "ışık (2).webp",
    ]);
  });

  it("replaces path separators, Windows-forbidden and control characters", () => {
    expect(
      outputNames(["../../etc/passwd", 'a\\b:c*d?e"f<g>h|i.jpg', "tab\there\u0000.png"]),
    ).toEqual(["_._etc_passwd", "a_b_c_d_e_f_g_h_i.jpg", "tab_here_.png"]);
    expect(outputNames(["del\u007f\u0085.png"])).toEqual(["del__.png"]);
  });

  it("removes the bidi overrides that disguise an extension", () => {
    expect(outputNames(["photo‮gpj.exe", "x⁦y.png"])).toEqual(["photo_gpj.exe", "x_y.png"]);
  });

  it("keeps the zero-width joiner of emoji sequences", () => {
    expect(outputNames(["👩‍💻.png"])).toEqual(["👩‍💻.png"]);
  });

  it("trims leading dots and spaces and trailing dots and spaces", () => {
    expect(outputNames(["  .env", "name. . .", " a.jpg ", "b..jpg"])).toEqual([
      "file.env",
      "name",
      "a.jpg",
      "b.jpg",
    ]);
  });

  it("uses the fallback when nothing usable is left", () => {
    expect(outputNames(["...", " ", ".jpg"])).toEqual(["file", "file (2)", "jpg"]);
    expect(outputNames(["..."], { fallback: "image", extension: "jpg" })).toEqual(["image.jpg"]);
  });

  it("prefixes Windows device names, with or without an extension", () => {
    expect(outputNames(["CON", "nul.jpg", "com1.tar.gz", "lpt9", "console.jpg"])).toEqual([
      "_CON",
      "_nul.jpg",
      "_com1.tar.gz",
      "_lpt9",
      "console.jpg",
    ]);
  });

  it(`caps names at ${MAX_NAME_BYTES} UTF-8 bytes without splitting a character`, () => {
    const turkish = `${"ğ".repeat(150)}.jpg`; // 300 bytes of name
    const emoji = `${"👍🏽".repeat(40)}.png`; // 8 bytes per skin-toned thumb
    const [a, b, a2] = outputNames([turkish, emoji, turkish]) as [string, string, string];
    for (const name of [a, b, a2]) expect(bytes(name)).toBeLessThanOrEqual(MAX_NAME_BYTES);
    expect(a).toBe(`${"ğ".repeat(98)}.jpg`);
    expect(b).toBe(`${"👍🏽".repeat(24)}.png`);
    expect(a2).toBe(`${"ğ".repeat(96)} (2).jpg`);
  });
});
