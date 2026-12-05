/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "./helpers/fixtures";

// On every built page Astro's island prescripts sit in <head> before any
// stylesheet, so no classic script pauses the HTML parser inside the body, and the first frame
// holds the whole tool section and the direct answer.

const pages = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
  .map((entry) => relative("dist", join(entry.parentPath, entry.name)).split(sep).join("/"));

for (const file of pages) {
  test(`${file}: no classic inline script in the body; island prescripts before any stylesheet`, () => {
    const html = readFileSync(join("dist", file), "utf8");
    const bodyAt = html.indexOf("<body");
    expect(html.slice(bodyAt)).not.toMatch(/<script>/);
    const head = html.slice(0, bodyAt);
    const island = head.indexOf("customElements.define(`astro-island`");
    if (!html.includes("<astro-island")) return;
    expect(island, "island definition in <head>").toBeGreaterThan(0);
    const firstStyle = head.search(/<link rel="stylesheet"|<style\b/);
    if (firstStyle >= 0) expect(island).toBeLessThan(firstStyle);
  });
}

test("the EXIF Remover island still hydrates with its bootstrap in <head>", async ({ page }) => {
  await page.goto("/exif-remover/");
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByRole("button", { name: "Choose images" })).toBeEnabled();
});
