// Visual reference check: renders Home, the tools directory and an article from the real
// components with the labelled dev fixtures (12 sample tools, as in the mockups) at 1366 and 390 px,
// English and Arabic, light and dark, and saves each as design-review/foundation/
// <page>-<locale>-<theme>-<viewport>.jpg, named like the design reference images, so each capture
// can be compared with its reference.
// Usage: pnpm design:foundation. Starts its own `astro dev` (dev toolbar off) on port 4331. Fails
// when the folder reaches 3.5 MB or a page logs an error.
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { dev } from "astro";

const OUT = "design-review/foundation";
const MAX_BYTES = 3_500_000;
const QUALITY = 60;
const PAGES = [
  { name: "home", path: (locale: string) => `/dev/fixtures/home/${locale}-12/` },
  { name: "directory", path: (locale: string) => `/dev/fixtures/tools/${locale}-12/` },
  { name: "article", path: (locale: string) => `/dev/fixtures/article/${locale}/` },
] as const;
const VIEWPORTS = [
  { name: "desktop", width: 1366, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) if (file.endsWith(".jpg")) rmSync(join(OUT, file));

const server = await dev({
  logLevel: "warn",
  server: { host: "127.0.0.1", port: 4331 },
  devToolbar: { enabled: false },
});
const base = `http://127.0.0.1:${server.address.port}`;
const browser = await chromium.launch({ args: ["--disable-partial-raster"] });
const errors: string[] = [];

try {
  for (const theme of ["light", "dark"] as const) {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
        colorScheme: theme,
      });
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(`${page.url()}: ${error}`));
      for (const locale of ["en", "ar"] as const) {
        for (const { name, path } of PAGES) {
          await page.goto(base + path(locale), { waitUntil: "networkidle" });
          await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
          await page.evaluate(() => document.fonts.ready);
          const file = join(OUT, `${name}-${locale}-${theme}-${viewport.name}.jpg`);
          await page.screenshot({
            path: file,
            fullPage: true,
            type: "jpeg",
            quality: QUALITY,
            animations: "disabled",
            caret: "hide",
          });
          console.log(file);
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.stop();
}

const total = readdirSync(OUT).reduce((sum, file) => sum + statSync(join(OUT, file)).size, 0);
console.log(`${OUT}/ total ${(total / 1e6).toFixed(2)} MB`);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
}
if (total >= MAX_BYTES) {
  console.error(`${OUT}/ is over the ${MAX_BYTES / 1e6} MB budget.`);
  process.exitCode = 1;
}
