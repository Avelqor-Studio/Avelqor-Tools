// Review captures of the built pages: Home, the /image/ hub and the
// EXIF Remover tool page from dist/, at 360, 768 and 1280 px, light and dark, left to right and
// right to left, first screen (900 px tall), into design-review/pages/<page>-<dir>-<theme>-<width>.jpg.
// No Arabic page is published, so "rtl" is the built English page with `dir="rtl"` set in the
// browser before the capture: a layout and mirroring check (icons, chevrons, logical CSS), not
// Arabic typography. The Arabic fixtures are captured by `pnpm design:foundation`.
// Usage: pnpm build && pnpm design:pages. Serves dist/ with `astro preview` on port 4332. Fails
// when the folder passes 4 MB or a page logs an error.
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "astro";

const OUT = "design-review/pages";
const MAX_BYTES = 4_000_000;
const PAGES = [
  { name: "home", path: "/" },
  { name: "image-hub", path: "/image/" },
  { name: "exif-remover", path: "/exif-remover/" },
] as const;
const WIDTHS = [360, 768, 1280] as const;

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) if (file.endsWith(".jpg")) rmSync(join(OUT, file));

const server = await preview({ logLevel: "warn", server: { host: "127.0.0.1", port: 4332 } });
const base = "http://127.0.0.1:4332";
const browser = await chromium.launch({ args: ["--disable-partial-raster"] });
const errors: string[] = [];

try {
  for (const theme of ["light", "dark"] as const) {
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
        colorScheme: theme,
      });
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(`${page.url()}: ${error}`));
      for (const { name, path } of PAGES) {
        for (const dir of ["ltr", "rtl"] as const) {
          await page.goto(base + path, { waitUntil: "networkidle" });
          await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
          if (dir === "rtl")
            await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
          await page.evaluate(() => document.fonts.ready);
          await page.screenshot({
            path: join(OUT, `${name}-${dir}-${theme}-${width}.jpg`),
            fullPage: false,
            type: "jpeg",
            quality: 60,
            animations: "disabled",
          });
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.stop();
}

const bytes = readdirSync(OUT)
  .filter((file) => file.endsWith(".jpg"))
  .reduce((sum, file) => sum + statSync(join(OUT, file)).size, 0);
console.log(
  `${OUT}: ${readdirSync(OUT).filter((f) => f.endsWith(".jpg")).length} captures, ${bytes} B`,
);
if (errors.length > 0) throw new Error(`Page errors:\n${errors.join("\n")}`);
if (bytes > MAX_BYTES) throw new Error(`${OUT} is ${bytes} B, over ${MAX_BYTES}`);
