/// <reference types="node" />
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { arabicFontUrl, latinFontUrl } from "../../src/config/fonts";
import { parseTokens } from "../../src/styles/contrast";
import { codePointsOf, namesOf } from "./woff2";

// The shipped fonts: Avelqor Sans and Avelqor Arabic, renamed subsets of
// IBM Plex Sans 3.201 and IBM Plex Sans Arabic 1.101 under OFL 1.1, built by
// scripts/fonts/build_plex.py. Everything below is read from the files and CSS as shipped.

const FONTS_DIR = "public/fonts";
// <family>-<subset>.<first 8 hex of the file's SHA-256>.woff2
const HASHED_NAME = /^avelqor-(?:sans-latin|arabic-[46]00)\.([0-9a-f]{8})\.woff2$/;
const OVERRIDES = ["size-adjust", "ascent-override", "descent-override", "line-gap-override"];
const css = readFileSync("src/styles/fonts.css", "utf8");
const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map((match) => match[1] ?? "");
const descriptor = (face: string, name: string): string | undefined =>
  new RegExp(`${name}:\\s*([^;]+);`).exec(face)?.[1]?.trim();
const webFaces = faces.filter((face) => face.includes("url("));
const files = readdirSync(FONTS_DIR).filter((file) => file.endsWith(".woff2"));
const fileOf = (face: string) => /url\("\/fonts\/([^"]+)"\)/.exec(face)?.[1] ?? "";
const bytesOf = (file: string) => readFileSync(join(FONTS_DIR, file));

/** Code points covered by a unicode-range value such as "U+0020-007E, U+0131". */
function codePoints(range: string): Set<number> {
  const points = new Set<number>();
  for (const part of range.split(",")) {
    const [start = "", end = start] = part.trim().replace(/^U\+/i, "").split("-");
    const last = Number.parseInt(end, 16);
    for (let point = Number.parseInt(start, 16); point <= last; point++) points.add(point);
  }
  return points;
}

const has = (points: Set<number>, text: string) =>
  [...text].filter((char) => char !== " " && !points.has(char.codePointAt(0) ?? 0));

describe("Avelqor font files", () => {
  it("ships the three subsets, served by fonts.css and nothing else", () => {
    expect(files).toHaveLength(3);
    expect(webFaces.map(fileOf).toSorted()).toEqual(files.toSorted());
    expect(webFaces.map((face) => descriptor(face, "font-family"))).toEqual([
      '"Avelqor Sans"',
      '"Avelqor Arabic"',
      '"Avelqor Arabic"',
    ]);
    expect(webFaces.map((face) => descriptor(face, "font-weight"))).toEqual([
      "400 700",
      "400",
      "600",
    ]);
  });

  it("names every file by its content hash, so /fonts/* can be immutable", () => {
    for (const file of files) {
      const hash = HASHED_NAME.exec(file)?.[1];
      expect(hash, file).toBeDefined();
      expect(createHash("sha256").update(bytesOf(file)).digest("hex").slice(0, 8), file).toBe(hash);
    }
  });

  it("declares each face's unicode-range exactly as its file's cmap", () => {
    for (const face of webFaces) {
      const declared = codePoints(descriptor(face, "unicode-range") ?? "");
      const mapped = codePointsOf(bytesOf(fileOf(face)));
      expect(
        [...declared].toSorted((a, b) => a - b),
        fileOf(face),
      ).toEqual([...mapped].toSorted((a, b) => a - b));
    }
  });

  it("keeps the Reserved Font Name out of every name record, IBM's notice in (OFL 1.1)", () => {
    for (const file of files) {
      const names = namesOf(bytesOf(file));
      expect(names.length, file).toBeGreaterThan(0);
      for (const [id, text] of names)
        expect(text.toLowerCase(), `${file} name ${id}`).not.toContain("plex");
      expect(names.find(([id]) => id === 0)?.[1], file).toContain("IBM Corp.");
      expect(names.find(([id]) => id === 13)?.[1], file).toContain("SIL Open Font License");
      const family = names.find(([id]) => id === 16)?.[1] ?? names.find(([id]) => id === 1)?.[1];
      expect(family, file).toBe(
        file.startsWith("avelqor-sans") ? "Avelqor Sans" : "Avelqor Arabic",
      );
    }
  });

  it("ships IBM's OFL text, with the Reserved Font Name, next to the fonts", () => {
    const text = readFileSync(join(FONTS_DIR, "OFL.txt"), "utf8");
    expect(text).toContain('Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"');
    expect(text).toContain("SIL Open Font License, Version 1.1");
  });

  it("covers Latin, Turkish, the author name and symbols in the preloaded file", () => {
    expect(latinFontUrl).toMatch(/^\/fonts\/avelqor-sans-latin\.[0-9a-f]{8}\.woff2$/);
    const latin = codePointsOf(bytesOf(latinFontUrl.slice("/fonts/".length)));
    const sample = "Suliaman İbrahim İıĞğŞşÇçÖöÜü ₺ € 0123456789 « » ‑ ABCxyz.,;:!?";
    expect(has(latin, sample)).toEqual([]);
  });

  it("covers Arabic letters, harakat and punctuation in both Arabic weights", () => {
    for (const file of files.filter((name) => name.startsWith("avelqor-arabic"))) {
      const arabic = codePointsOf(bytesOf(file));
      expect(has(arabic, "ابتثجحخدذرزسشصضطظعغفقكلمنهوي ء ، ؛ ؟ « »"), file).toEqual([]);
      expect(has(arabic, "ًٌٍَُِّْ"), file).toEqual([]);
    }
  });

  it("names the shipped Arabic 400 file for the Arabic pages' preload", () => {
    expect(arabicFontUrl).toMatch(/^\/fonts\/avelqor-arabic-400\.[0-9a-f]{8}\.woff2$/);
    expect(files).toContain(arabicFontUrl.slice("/fonts/".length));
  });

  it("keeps an English page within the font budget: one file of at most 64 KB", () => {
    // Arabic files load only for Arabic text (unicode-range); Lighthouse allows 2 files, 64 KB.
    expect(statSync(join("public", latinFontUrl)).size).toBeLessThanOrEqual(64 * 1024);
  });

  it("swaps every web face and never synthesizes bold", () => {
    for (const face of webFaces) expect(descriptor(face, "font-display")).toBe("swap");
    expect(css).toMatch(/:root\s*{\s*font-synthesis-weight: none;\s*}/);
  });

  it("declares metric-matched fallback faces, limited to their script's range", () => {
    const fallbacks = faces.filter((face) => descriptor(face, "font-family")?.includes("Fallback"));
    // Latin: Arial and Roboto; Arabic: Segoe UI, Arial and the Linux faces Noto Sans Arabic,
    // DejaVu Sans and FreeSerif; each at two weights.
    expect(fallbacks).toHaveLength(14);
    for (const face of fallbacks) {
      for (const name of OVERRIDES) expect(descriptor(face, name), name).toMatch(/^\d+\.\d{2}%$/);
      expect(descriptor(face, "src")).toMatch(/^local\(/);
      expect(descriptor(face, "unicode-range")).toBeDefined();
    }
  });

  it("stacks Avelqor Sans first, then Avelqor Arabic, then the fallbacks", () => {
    const stack = parseTokens(readFileSync("src/styles/tokens.css", "utf8")).light.get(
      "--font-sans",
    );
    expect(stack?.replace(/\s+/g, " ")).toBe(
      '"Avelqor Sans", "Avelqor Arabic", "Avelqor Sans Fallback", "Avelqor Sans Fallback Roboto", "Avelqor Arabic Fallback", "Avelqor Arabic Fallback Arial", "Avelqor Arabic Fallback Noto", "Avelqor Arabic Fallback DejaVu", "Avelqor Arabic Fallback FreeSerif", var(--avelqor-font)',
    );
  });
});

describe("Arabic fallback metrics on the site's joined text", () => {
  const joined = JSON.parse(readFileSync("scripts/fonts/arabic-joined-metrics.json", "utf8")) as {
    faces: Record<string, { sizeAdjust: string; ascentOverride: string; descentOverride: string }>;
  };
  const value = (face: string, name: string) =>
    Number.parseFloat(descriptor(face, name)?.replace("%", "") ?? "NaN");
  const key = (face: string) =>
    `${descriptor(face, "font-family")?.replaceAll('"', "")} ${descriptor(face, "font-weight")}`;

  it("uses scripts/fonts/arabic_metrics.ts's values in every Arabic fallback face", () => {
    const arabic = faces.filter((face) =>
      descriptor(face, "font-family")?.startsWith('"Avelqor Arabic Fallback'),
    );
    expect(arabic.map(key).toSorted()).toEqual(Object.keys(joined.faces).toSorted());
    for (const face of arabic) {
      const metrics = joined.faces[key(face)];
      expect(descriptor(face, "size-adjust"), key(face)).toBe(metrics?.sizeAdjust);
      expect(descriptor(face, "ascent-override"), key(face)).toBe(metrics?.ascentOverride);
      expect(descriptor(face, "descent-override"), key(face)).toBe(metrics?.descentOverride);
      expect(descriptor(face, "line-gap-override"), key(face)).toBe("0.00%");
      // Avelqor Arabic's hhea: ascent 1085 and descent 415 of 1000 units, over the size-adjust.
      const sizeAdjust = value(face, "size-adjust") / 100;
      // Both are rounded to 2 decimals from the unrounded size-adjust, so compare the product.
      const ascent = value(face, "ascent-override") * sizeAdjust;
      const descent = value(face, "descent-override") * sizeAdjust;
      expect(Math.abs(ascent - 108.5), key(face)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(descent - 41.5), key(face)).toBeLessThanOrEqual(0.01);
    }
  });

  it("leaves the web faces and the Latin fallbacks as they were (9c134b7)", () => {
    expect(webFaces.map((face) => descriptor(face, "src"))).toEqual([
      'url("/fonts/avelqor-sans-latin.5734e18c.woff2") format("woff2")',
      'url("/fonts/avelqor-arabic-400.f391db68.woff2") format("woff2")',
      'url("/fonts/avelqor-arabic-600.64ca387e.woff2") format("woff2")',
    ]);
    const latin = faces
      .filter((face) => descriptor(face, "font-family")?.startsWith('"Avelqor Sans Fallback'))
      .map((face) => [key(face), ...OVERRIDES.map((name) => descriptor(face, name))]);
    expect(latin).toEqual([
      ["Avelqor Sans Fallback 400", "100.59%", "101.90%", "27.34%", "0.00%"],
      ["Avelqor Sans Fallback Roboto 400", "101.35%", "101.13%", "27.13%", "0.00%"],
      ["Avelqor Sans Fallback 700", "98.23%", "104.35%", "28.00%", "0.00%"],
      ["Avelqor Sans Fallback Roboto 700", "104.57%", "98.02%", "26.30%", "0.00%"],
    ]);
  });
});
