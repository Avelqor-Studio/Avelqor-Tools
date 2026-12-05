import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";

// The built /licenses/ page: each shipped package, the font and the icons
// with license, version, pinned source and full text; no client JS; no HEVC decoder in R1
//; axe in light and dark.
const PAGE = "/licenses/";

const entry = (page: Page, id: string) => page.locator(`section#${id}`);

test("lists the Avelqor fonts (OFL-1.1) and Lucide (ISC) with version, source and full text", async ({
  page,
}) => {
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { level: 1, name: "Licenses" })).toBeVisible();

  // Renamed subsets of IBM Plex: the source and IBM's notice are named.
  const sans = entry(page, "avelqor-sans");
  await expect(sans.getByRole("heading", { level: 2 })).toHaveText("Avelqor Sans 3.201");
  await expect(sans.locator("dd").first()).toHaveText("OFL-1.1");
  await expect(sans.getByRole("link", { name: /^IBM Plex Sans 3\.201/ })).toHaveAttribute(
    "href",
    /google\/fonts\/blob\/86aced91de05cd4f96a06838124cca45be337b2b\/ofl\/ibmplexsans\//,
  );
  await expect(sans.locator("pre")).toContainText("SIL OPEN FONT LICENSE Version 1.1");
  await expect(sans.locator("pre")).toContainText('Reserved Font Name "Plex"');
  const arabic = entry(page, "avelqor-arabic");
  await expect(arabic.getByRole("heading", { level: 2 })).toHaveText("Avelqor Arabic 1.101");
  await expect(arabic.getByRole("link", { name: /^IBM Plex Sans Arabic 1\.101/ })).toBeVisible();

  const lucide = entry(page, "lucide");
  await expect(lucide.getByRole("heading", { level: 2 })).toHaveText(/^lucide \d+\.\d+\.\d+$/);
  await expect(lucide.locator("dd").first()).toHaveText("ISC");
  await expect(lucide.getByRole("link", { name: /^lucide-[\d.]+\.tgz \(npm\)$/ })).toHaveAttribute(
    "href",
    /^https:\/\/registry\.npmjs\.org\/lucide\/-\/lucide-[\d.]+\.tgz$/,
  );
  await expect(lucide.locator("pre")).toContainText("ISC License");

  // Every entry is in the contents list, with its own full text.
  const sections = page.locator("section.entry");
  await expect(page.locator(".contents li")).toHaveCount(await sections.count());
  for (const section of await sections.all()) {
    await expect(section.locator("pre").first()).not.toBeEmpty();
  }

  const details = sans.locator("details");
  await expect(details.locator("pre")).toBeHidden();
  await details.locator("summary").click();
  await expect(details.locator("pre")).toBeVisible();
});

test("lists utif2 (MIT, Photopea) with its full text, and no pako: the fflate shim replaces it", async ({
  page,
}) => {
  await page.goto(PAGE);
  const utif = entry(page, "utif2");
  await expect(utif.getByRole("heading", { level: 2 })).toHaveText("utif2 4.1.0");
  await expect(utif.locator("dd").first()).toHaveText("MIT");
  await expect(utif.locator("pre")).toContainText("Copyright (c) 2017 Photopea");
  await expect(utif.locator("pre")).toContainText("Permission is hereby granted, free of charge");
  await expect(utif.locator("pre")).toContainText('THE SOFTWARE IS PROVIDED "AS IS"');
  // Utif2's pako import is aliased to src/lib/image/decoders/pako-shim.ts.
  await expect(entry(page, "pako")).toHaveCount(0);
  await expect(page.locator("main h2", { hasText: /^pako / })).toHaveCount(0);
});

test("ships no HEVC decoder and no client JS", async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator("main")).not.toContainText(/libheif|libde265|LGPL|GPL-/);
  await expect(page.locator("astro-island")).toHaveCount(0);
});

test("wraps license texts at 360 px without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(PAGE);
  for (const summary of await page.locator("main summary").all()) await summary.click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(PAGE);
    for (const summary of await page.locator("main summary").all()) await summary.click();
    await expectNoAxeViolations(page);
  });
}
