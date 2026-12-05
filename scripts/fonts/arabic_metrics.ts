// The Arabic fallback faces' metrics, matched on the site's own joined Arabic text.
// build_plex.py matched them on isolated letters (LETTERS_AR, the cmap advances of the
// isolated forms), but Arabic is joined and shaped, and the site's text ran 4–10% wider in the
// fallback faces than in Avelqor Arabic: the /ar/business/ intro took one line more before the
// font arrived (font-swap CLS 0.023 on Windows and on Linux).
//
// Corpus: every src/content/**/ar.md and every value of src/i18n/ui*.ar.json, Markdown syntax,
// link targets, tags and placeholders removed, split on whitespace; a token with at least one
// Arabic-script code point counts, with its punctuation, as often as it occurs. Each face is loaded
// in Playwright's Chromium as a FontFace from the font file's bytes (never local(), so the result
// does not depend on the fonts installed here), with the Arabic face's unicode-range and Avelqor
// Sans after it, as the page draws Latin punctuation and digits. For each weight:
//   size-adjust = Σ freq × width(token, Avelqor Arabic) / Σ freq × width(token, fallback)
// and ascent/descent from Avelqor Arabic's hhea (read from the WOFF2 files: upm 1000, ascent 1085,
// descent −415, line gap 0) divided by it, rounded to 2 decimals as build_plex.py does.
//
// Usage: `pnpm fonts:arabic-metrics` writes scripts/fonts/arabic-joined-metrics.json and prints
// it; build_plex.py and tests/unit/fonts.test.ts read that file. Fallback files: the Windows fonts
// of this machine and FONT_CACHE (%TEMP%/avelqor-fonts), as build_plex.py's FALLBACKS lists them;
// a missing file is "not measured" and its face keeps its current values.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { chromium } from "@playwright/test";

const ROOT = join(import.meta.dirname, "..", "..");
const FONT_CACHE = join(tmpdir(), "avelqor-fonts");
const OUT = join(import.meta.dirname, "arabic-joined-metrics.json");

/** A WOFF2 file's untransformed table, by its known-tag index (head 1, hhea 2), decompressed. */
function woff2Table(file: string, wanted: number): Buffer {
  const font = readFileSync(file);
  if (font.toString("latin1", 0, 4) !== "wOF2") throw new Error(`${file} is not WOFF2`);
  const numTables = font.readUInt16BE(12);
  const compressedSize = font.readUInt32BE(20);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i += 1) {
      const byte = font.readUInt8(at++);
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error("bad UIntBase128");
  };
  const tables: { index: number; length: number }[] = [];
  for (let i = 0; i < numTables; i += 1) {
    const flags = font.readUInt8(at++);
    const index = flags & 0x3f;
    if (index === 0x3f) at += 4;
    const origLength = base128();
    const version = flags >> 6;
    // glyf (10) and loca (11) are transformed at version 0, every other table at a non-zero one.
    const transformed = index === 10 || index === 11 ? version === 0 : version !== 0;
    tables.push({ index, length: transformed ? base128() : origLength });
  }
  const data = brotliDecompressSync(font.subarray(at, at + compressedSize));
  let offset = 0;
  for (const table of tables) {
    if (table.index === wanted) return data.subarray(offset, offset + table.length);
    offset += table.length;
  }
  throw new Error(`${file} has no table ${wanted}`);
}

/** Avelqor Arabic's hhea and unitsPerEm, read from the 400 file (build_plex.py uses the same). */
function referenceHhea(file: string) {
  const head = woff2Table(file, 1);
  const hhea = woff2Table(file, 2);
  return {
    unitsPerEm: head.readUInt16BE(18),
    ascent: hhea.readInt16BE(4),
    descent: hhea.readInt16BE(6),
    lineGap: hhea.readInt16BE(8),
  };
}

type Weight = 400 | 600;
const WEIGHTS: readonly Weight[] = [400, 600];

/** build_plex.py's FALLBACKS[("arabic", weight)]: face name suffix and file per weight. */
const FALLBACKS: Readonly<Record<string, Readonly<Record<Weight, string>>>> = {
  "Avelqor Arabic Fallback": {
    400: "C:/Windows/Fonts/segoeui.ttf",
    600: "C:/Windows/Fonts/segoeuib.ttf",
  },
  "Avelqor Arabic Fallback Arial": {
    400: "C:/Windows/Fonts/arial.ttf",
    600: "C:/Windows/Fonts/arialbd.ttf",
  },
  "Avelqor Arabic Fallback Noto": {
    400: join(FONT_CACHE, "NotoSansArabic-Regular.ttf"),
    600: join(FONT_CACHE, "NotoSansArabic-Bold.ttf"),
  },
  "Avelqor Arabic Fallback DejaVu": {
    400: join(FONT_CACHE, "DejaVuSans.ttf"),
    600: join(FONT_CACHE, "DejaVuSans-Bold.ttf"),
  },
  "Avelqor Arabic Fallback FreeSerif": {
    400: join(FONT_CACHE, "FreeSerif.ttf"),
    600: join(FONT_CACHE, "FreeSerifBold.ttf"),
  },
};

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;

function files(dir: string, test: (name: string) => boolean): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted();
}

/** Token → frequency over the site's Arabic text. */
function arabicCorpus(root = ROOT): Map<string, number> {
  const texts = [
    ...files(join(root, "src", "content"), (name) => name === "ar.md").map((file) =>
      readFileSync(file, "utf8"),
    ),
    ...files(join(root, "src", "i18n"), (name) => /^ui.*\.ar\.json$/.test(name)).flatMap((file) =>
      Object.values(JSON.parse(readFileSync(file, "utf8")) as Record<string, string>),
    ),
  ];
  const counts = new Map<string, number>();
  for (const text of texts) {
    const plain = text
      .replace(/\]\([^)]*\)/g, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/\{\{[^}]*\}\}|\{\w+\}/g, " ")
      .replace(/[#*_`>[\]()|{}]/g, " ");
    for (const token of plain.split(/\s+/)) {
      if (ARABIC.test(token)) counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }
  return counts;
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const fontFile = (prefix: string) => {
  const name = readdirSync(join(ROOT, "public", "fonts")).find(
    (file) => file.startsWith(prefix) && file.endsWith(".woff2"),
  );
  if (!name) throw new Error(`No public/fonts/${prefix}*.woff2`);
  return join(ROOT, "public", "fonts", name);
};
/** The Arabic face's unicode-range, from fonts.css (its own cmap). */
function arabicRange(): string {
  const css = readFileSync(join(ROOT, "src", "styles", "fonts.css"), "utf8");
  const block = /font-family: "Avelqor Arabic";[\s\S]*?unicode-range: ([^;]+);/.exec(css);
  if (!block?.[1]) throw new Error("No Avelqor Arabic unicode-range in fonts.css");
  return block[1];
}

const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

async function main(): Promise<void> {
  const corpus = arabicCorpus();
  const tokens = [...corpus.entries()];
  const used = new Set([...tokens.map(([token]) => token).join("")].filter((c) => ARABIC.test(c)));
  const hhea = referenceHhea(fontFile("avelqor-arabic-400."));
  if (JSON.stringify(referenceHhea(fontFile("avelqor-arabic-600."))) !== JSON.stringify(hhea))
    throw new Error("Avelqor Arabic 400 and 600 differ in hhea");
  const faces: { family: string; weight: Weight; file: string }[] = [
    { family: "Ref", weight: 400, file: fontFile("avelqor-arabic-400.") },
    { family: "Ref", weight: 600, file: fontFile("avelqor-arabic-600.") },
  ];
  const report: Record<string, unknown> = {};
  const fontFiles: Record<string, string> = {};
  for (const [name, byWeight] of Object.entries(FALLBACKS)) {
    for (const weight of WEIGHTS) {
      const file = byWeight[weight];
      if (existsSync(file)) faces.push({ family: `${name} ${weight}`, weight, file });
      else report[`${name} ${weight}`] = "not measured: font file not on this machine";
    }
  }
  const latin = fontFile("avelqor-sans-latin.");
  const loaded = [...faces, { family: "Latin", weight: 400 as Weight, file: latin }].map((face) => {
    const bytes = readFileSync(face.file);
    // Repo files relative to the root, cache files as %TEMP%/…: no local user path in the output.
    const name = face.file
      .replaceAll("\\", "/")
      .replace(`${ROOT.replaceAll("\\", "/")}/`, "")
      .replace(`${FONT_CACHE.replaceAll("\\", "/")}/`, "%TEMP%/avelqor-fonts/");
    fontFiles[name] = sha256(bytes);
    return { ...face, base64: bytes.toString("base64") };
  });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const measured = await page.evaluate(
      async ({ loaded, tokens, range, used }) => {
        const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        for (const face of loaded) {
          const font = new FontFace(face.family, bytes(face.base64), {
            weight: String(face.weight),
            ...(face.family === "Latin" ? {} : { unicodeRange: range }),
          });
          document.fonts.add(await font.load());
        }
        const context = document.createElement("canvas").getContext("2d");
        if (!context) throw new Error("no canvas");
        const sums: Record<string, number> = {};
        const missing: Record<string, string> = {};
        const sentinel = (family: string, weight: number, char: string, other: string) => {
          context.font = `${weight} 100px "${family}", "${other}"`;
          return context.measureText(char).width;
        };
        for (const face of loaded.filter((f) => f.family !== "Latin")) {
          context.font = `${face.weight} 100px "${face.family}", "Latin"`;
          let sum = 0;
          for (const [token, count] of tokens) sum += count * context.measureText(token).width;
          sums[`${face.family}|${face.weight}`] = sum;
          // A code point the face lacks is drawn by the next family: two different next families
          // then give two widths.
          const lacks = used.filter(
            (char) =>
              Math.abs(
                sentinel(face.family, face.weight, char, "Latin") -
                  sentinel(face.family, face.weight, char, face.family === "Ref" ? "Latin" : "Ref"),
              ) > 0.01,
          );
          if (face.family !== "Ref" && lacks.length > 0)
            missing[`${face.family}`] = lacks
              .map((c) => `U+${c.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}`)
              .join(" ");
        }
        return { sums, missing };
      },
      {
        loaded: loaded.map(({ family, weight, base64 }) => ({ family, weight, base64 })),
        tokens,
        range: arabicRange(),
        used: [...used],
      },
    );
    for (const face of faces.filter((f) => f.family !== "Ref")) {
      const name = face.family.replace(/ \d+$/, "");
      const reference = measured.sums[`Ref|${face.weight}`] ?? 0;
      const fallback = measured.sums[`${face.family}|${face.weight}`] ?? 0;
      const sizeAdjust = reference / fallback;
      report[`${name} ${face.weight}`] = {
        sizeAdjust: percent(sizeAdjust),
        ascentOverride: percent(hhea.ascent / hhea.unitsPerEm / sizeAdjust),
        descentOverride: percent(-hhea.descent / hhea.unitsPerEm / sizeAdjust),
        lineGapOverride: percent(hhea.lineGap / hhea.unitsPerEm / sizeAdjust),
        ...(measured.missing[face.family]
          ? { missingCodePoints: measured.missing[face.family] }
          : {}),
      };
    }
    const output = {
      generatedBy: "scripts/fonts/arabic_metrics.ts",
      method:
        "Σ freq × canvas measureText width at 100 px, Avelqor Arabic over the fallback, on the site's joined Arabic tokens",
      corpus: {
        tokens: corpus.size,
        occurrences: tokens.reduce((sum, [, count]) => sum + count, 0),
        arabicCodePoints: used.size,
      },
      referenceHhea: hhea,
      fontFiles,
      faces: report,
    };
    writeFileSync(OUT, `${JSON.stringify(output, null, 2)}\n`);
    console.log(JSON.stringify(output, null, 2));
  } finally {
    await browser.close();
  }
}

if (import.meta.main) await main();
