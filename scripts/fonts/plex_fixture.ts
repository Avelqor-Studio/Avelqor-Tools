// Rendering evidence for the shipped Avelqor Sans and Avelqor Arabic files:
//   node scripts/fonts/plex_fixture.ts [png]
// Copies scripts/fonts/plex-fixture.html, src/styles/fonts.css (URLs made relative) and the WOFF2
// files of public/fonts/ into a temporary folder, renders the fixture in Playwright's Chromium and
// prints JSON evidence; a full-page screenshot is saved only when [png] is given. Measured:
// - joining: a connected word is narrower than its letters set apart (init/medi/fina applied);
// - lam-alef: "لا" is narrower than "ل" + "ا" set apart (the rlig ligature);
// - marks: adding harakat does not change the word's advance (mark positioning, not spacing);
// - line boxes: for each fixture line (mixed Arabic, Latin and digits, lam-alef, harakat) and each
//   case (weight, size, line height), how far its rendered ink reaches above and below its own
//   line box. Each one-line <p> is captured at device scale 4 (0.25 px rows) with half an em of
//   margin around it; a row holds ink when a pixel's darkest channel is below 192 (at least a
//   quarter covered). A line counts as clipped when ink lies outside its line box: what a one-line
//   overflow: hidden box would cut, and what reaches into the neighbouring line's box.
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [png] = process.argv.slice(2);
const SCALE = 4;
const INK = 192;
const dir = mkdtempSync(join(tmpdir(), "avelqor-fixture-"));
copyFileSync("scripts/fonts/plex-fixture.html", join(dir, "plex-fixture.html"));
writeFileSync(
  join(dir, "fonts.css"),
  readFileSync("src/styles/fonts.css", "utf8").replaceAll('url("/fonts/', 'url("'),
);
const files = readdirSync("public/fonts").filter((name) => name.endsWith(".woff2"));
for (const name of files) copyFileSync(join("public/fonts", name), join(dir, name));

type Case = { weight: number; px: number; lineHeight: number };
// Body sizes 14, 16 and 20 px at 400 and 600; heading sizes 24, 30 and 36 px at 600. Line heights:
// the requested 1.5 and 1.6 (body) and 1.4 (headings), today's rendered values 1.5 and 1.2, and
// 1.7 and 1.8 to find the first value without clipped lines.
const CASES: Case[] = [];
for (const weight of [400, 600])
  for (const px of [14, 16, 20])
    for (const lineHeight of [1.2, 1.4, 1.5, 1.6, 1.7, 1.8]) CASES.push({ weight, px, lineHeight });
for (const px of [24, 30, 36])
  for (const lineHeight of [1.2, 1.4, 1.5, 1.6, 1.7, 1.8])
    CASES.push({ weight: 600, px, lineHeight });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 2400, height: 800 },
    deviceScaleFactor: SCALE,
  });
  await page.addInitScript((cases) => {
    (window as unknown as { FIXTURE_CASES: unknown }).FIXTURE_CASES = cases;
  }, CASES);
  await page.goto(`file:///${join(dir, "plex-fixture.html").replaceAll("\\", "/")}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [400, 600].map((w) => document.fonts.load(`${w} 16px "Avelqor Arabic"`, "عربي")),
    );
  });
  const { faces, shaping } = await page.evaluate(() => {
    const width = (text: string, weight: number) => {
      const span = document.createElement("span");
      span.className = "probe";
      span.style.fontSize = "40px";
      span.style.fontWeight = String(weight);
      span.textContent = text;
      document.body.append(span);
      const w = span.getBoundingClientRect().width;
      span.remove();
      return w;
    };
    const ZWNJ = String.fromCharCode(0x200c); // zero-width non-joiner
    return {
      faces: [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.status}`),
      shaping: [400, 600].map((weight) => ({
        weight,
        joinedWord: width("بيتهم", weight),
        lettersApart: width(["ب", "ي", "ت", "ه", "م"].join(ZWNJ), weight),
        lamAlef: width("لا", weight),
        lamPlusAlefApart: width(`ل${ZWNJ}ا`, weight),
        wordWithoutMarks: width("متعلم", weight),
        wordWithMarks: width("مُتَعَلِّمٌ", weight),
      })),
    };
  });
  if (png) await page.screenshot({ path: png, fullPage: true });

  // Measurement layout: no captions or outlines, each line with an em of space around it.
  await page.addStyleTag({
    content: "h2 { display: none } p[data-px] { outline: none; margin: 0 0 1em }",
  });
  const boxes = await page.$$eval("p[data-px]", (ps) =>
    ps.map((p) => {
      const box = p.getBoundingClientRect();
      const data = (p as HTMLElement).dataset;
      return {
        weight: Number(data["weight"]),
        px: Number(data["px"]),
        lineHeight: Number(data["lineHeight"]),
        line: Number(data["line"]),
        top: box.top + window.scrollY,
        bottom: box.bottom + window.scrollY,
      };
    }),
  );
  const decoder = await browser.newPage();
  type Line = Case & {
    line: number;
    boxHeight: number;
    above: number;
    below: number;
    clipped: boolean;
  };
  const lines: Line[] = [];
  for (const box of boxes) {
    const pad = box.px / 2;
    const y = box.top - pad;
    const shot = await page.screenshot({
      fullPage: true,
      clip: { x: 0, y, width: 2400, height: box.bottom - box.top + 2 * pad },
    });
    const rows = await decoder.evaluate(
      async ({ b64, ink }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no 2d canvas");
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;
        let first = -1;
        let last = -1;
        for (let row = 0; row < img.height; row++) {
          for (let col = 0; col < img.width; col++) {
            const o = (row * img.width + col) * 4;
            if (Math.min(data[o] ?? 255, data[o + 1] ?? 255, data[o + 2] ?? 255) < ink) {
              if (first < 0) first = row;
              last = row;
              break;
            }
          }
        }
        return { first, last };
      },
      { b64: shot.toString("base64"), ink: INK },
    );
    const inkTop = y + rows.first / SCALE;
    const inkBottom = y + (rows.last + 1) / SCALE;
    const above = box.top - inkTop;
    const below = inkBottom - box.bottom;
    lines.push({
      weight: box.weight,
      px: box.px,
      lineHeight: box.lineHeight,
      line: box.line,
      boxHeight: Math.round((box.bottom - box.top) * 100) / 100,
      above: Math.round(above * 100) / 100,
      below: Math.round(below * 100) / 100,
      clipped: above > 0 || below > 0,
    });
  }

  const cases = CASES.map((c) => {
    const rows = lines.filter(
      (l) => l.weight === c.weight && l.px === c.px && l.lineHeight === c.lineHeight,
    );
    return {
      ...c,
      lines: rows.length,
      clipped: rows.filter((l) => l.clipped).map((l) => l.line),
      maxAbove: Math.max(...rows.map((l) => l.above)),
      maxBelow: Math.max(...rows.map((l) => l.below)),
    };
  });
  console.log(JSON.stringify({ faces, shaping, cases, lines, screenshot: png ?? null }, null, 2));
} finally {
  await browser.close();
}
