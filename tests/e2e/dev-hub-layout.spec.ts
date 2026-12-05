/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

// Runs in the `dev-pages` project against `astro dev`: the HubLayout fixture
// (src/pages/dev/_hub-layout.astro) exists only on the dev server.
const HUB = "/dev/hub-layout/";

test("shows the trail, one h1, the intro and every live demo tool", async ({ page }) => {
  await page.goto(HUB);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("Demo finance calculators");
  const nav = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(nav.locator("ol > li")).toHaveText(["Home", "Finance"]);
  // The current item is plain text, not a link.
  await expect(nav.getByRole("link")).toHaveText(["Home"]);
  await expect(nav.locator('span[aria-current="page"]')).toHaveText("Finance");
  const tools = page.getByRole("region", { name: "Tools" }).getByRole("link");
  await expect(tools).toHaveText([
    "Demo budget planner",
    "Demo savings goal",
    "Demo loan calculator",
    "Demo savings calculator",
  ]);
  await expect(page.getByText("Ships in a later release.")).toHaveCount(0);
});

test("has one JSON-LD block: site, person and the trail", async ({ page }) => {
  await page.goto(HUB);
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(blocks).toHaveLength(1);
  const graph = JSON.parse(blocks[0] ?? "")["@graph"] as { "@type": string }[];
  expect(graph.map((node) => node["@type"])).toEqual([
    "WebSite",
    "Organization",
    "Person",
    "BreadcrumbList",
  ]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(HUB);
    const { violations } = await new AxeBuilder({ page }).exclude("astro-dev-toolbar").analyze();
    expect(violations).toEqual([]);
  });
}

test("dist/ ships no HubLayout fixture route", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts.
  expect(existsSync("dist/index.html")).toBe(true);
  expect(existsSync("dist/dev/hub-layout")).toBe(false);
  const leaks: string[] = [];
  for (const entry of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:html|xml|txt|json|js|css)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    if (/dev\/hub-layout|Demo finance calculators/.test(readFileSync(file, "utf8"))) {
      leaks.push(file);
    }
  }
  expect(leaks).toEqual([]);
});
