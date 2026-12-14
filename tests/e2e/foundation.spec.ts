/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { THEME_STORAGE_KEY } from "../../src/config/theme";
import { expect, test } from "./fixtures";
import { expectNoAxeViolations } from "./helpers/axe";
import { liveCatalog } from "./helpers/catalog";
import { expectToolsPanelInViewport } from "./helpers/menu-panels";

// The foundation pages on the built site, served
// by the Pages runtime. Live content only: the EXIF remover is the one live tool on main.

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

test.describe("Home", () => {
  test("has one h1, the search, three facts and the live tool as a card", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("searchbox", { name: "Search tools" }).first()).toBeVisible();
    await expect(page.getByRole("list", { name: "About these tools" }).locator("li")).toHaveCount(
      3,
    );
    const tools = page.getByRole("region", { name: "Tools", exact: true });
    await expect(tools.getByRole("link", { name: "EXIF Remover" })).toHaveAttribute(
      "href",
      "/exif-remover/",
    );
    await expect(tools.getByRole("link", { name: /Compound Interest/ })).toHaveAttribute(
      "href",
      "/compound-interest-calculator/",
    );
    // Two published hubs (Image, Finance) show "Browse by category"; no article: no
    // blog section; no "Soon".
    await expect(page.getByRole("heading", { name: "Browse by category" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "From the blog" })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/\bsoon\b/i);
  });

  test('typing "exif" shows the EXIF remover; keyboard-only selection opens it', async ({
    page,
  }) => {
    await page.goto("/");
    const search = page.locator("#home-search");
    await search.click();
    await search.pressSequentially("exif");
    const results = page.locator("#home-search-results");
    await expect(results.getByRole("link")).toHaveText([/EXIF Remover/]);
    await expect(page.getByRole("status").filter({ hasText: "1 tool found." })).toHaveCount(1);
    await search.press("ArrowDown");
    await expect(results.getByRole("link").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/exif-remover\/$/);
  });

  test("shows an empty state for no match", async ({ page }) => {
    await page.goto("/");
    await page.locator("#home-search").fill("zzzz");
    await expect(page.locator("main").getByText("No tools found")).toBeVisible();
    await expect(page.locator("#home-search-results").getByRole("link")).toHaveText(
      "Browse all tools",
    );
  });

  test("LCP element is text", async ({ page }) => {
    await page.goto("/");
    const tag = await page.evaluate(
      () =>
        new Promise<string>((done) => {
          new PerformanceObserver((list) => {
            const last = list.getEntries().at(-1) as PerformanceEntry & { element?: Element };
            done(last.element?.tagName ?? "");
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    );
    expect(["H1", "P"]).toContain(tag);
  });

  test("has WebSite, Organization and Person JSON-LD only, without SearchAction", async ({
    page,
  }) => {
    await page.goto("/");
    const text = await page.locator('script[type="application/ld+json"]').textContent();
    const graph = JSON.parse(text ?? "{}")["@graph"] as { "@type": string }[];
    expect(graph.map((node) => node["@type"])).toEqual(["WebSite", "Organization", "Person"]);
    expect(text).not.toContain("SearchAction");
  });
});

test.describe("Tools directory", () => {
  test("lists every live tool by category with the count in bdi", async ({ page }) => {
    await page.goto("/tools/");
    await expect(page).toHaveTitle("All Free Online Tools: Calculators, Image and QR Tools");
    // The counts come from the registry's sources (helpers/catalog.ts), never typed here.
    const catalog = liveCatalog();
    await expect(page.locator("h1 bdi")).toHaveText(String(catalog.length));
    for (const category of new Set(catalog.map((tool) => tool.category))) {
      const tools = catalog.filter((tool) => tool.category === category);
      const section = page.locator(`section#${category}`);
      await expect(section.locator("h2 .count bdi"), category).toHaveText(String(tools.length));
      for (const { slug } of tools)
        await expect(section.locator(`a[href="/${slug}/"]`), slug).toHaveCount(1);
    }
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("All tools");
    const image = page.locator("section#image");
    await expect(image.getByRole("heading", { level: 2 })).toContainText("Image");
    await expect(image.getByRole("link", { name: "EXIF Remover" })).toBeVisible();
    await expect(image.getByRole("link", { name: "Resize Image" })).toBeVisible();
    for (const name of [
      "Image Converter",
      "PNG to JPG Converter",
      "JPG to PNG Converter",
      "WebP to JPG Converter",
      "WebP to PNG Converter",
      "PNG to WebP Converter",
      "AVIF to JPG Converter",
      "AVIF to PNG Converter",
      "TIFF to JPG Converter",
      "SVG to PNG Converter",
      "PNG to ICO Converter",
    ])
      await expect(image.getByRole("link", { name, exact: true })).toBeVisible();
    const finance = page.locator("section#finance");
    await expect(finance.getByRole("link", { name: /Compound Interest/ })).toBeVisible();
    for (const name of [
      "Loan Calculator",
      "Mortgage Calculator",
      "Personal Loan Calculator",
      "Car Loan Calculator",
      "Investment Calculator",
      "Dividend Calculator",
      "Retirement Calculator",
      "Savings Goal Calculator",
      "Inflation Calculator",
      "ROI Calculator",
    ])
      await expect(finance.getByRole("link", { name, exact: true })).toBeVisible();
    const business = page.locator("section#business");
    await expect(business.getByRole("heading", { level: 2 })).toContainText("Business");
    for (const name of [
      "Profit Margin Calculator",
      "Markup Calculator",
      "Break-Even Calculator",
      "VAT Calculator",
      "Time Card Calculator",
      "Overtime Calculator",
    ])
      await expect(business.getByRole("link", { name, exact: true })).toBeVisible();
    const qr = page.locator("section#qr");
    for (const name of [
      "QR Code Generator",
      "WiFi QR Code Generator",
      "Contact QR Code Generator",
      "Barcode Generator",
    ])
      await expect(qr.getByRole("link", { name, exact: true })).toBeVisible();
  });

  test("filters as you type with a polite count, and clears", async ({ page }) => {
    await page.goto("/tools/");
    const search = page.locator("#directory-search");
    await search.fill("zzzz");
    await expect(page.locator("main").getByText("No tools found")).toBeVisible();
    await expect(page.locator("#directory-status")).toHaveText("No tools match your search.");
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(search).toBeFocused();
    await expect(page.locator("main").getByRole("link", { name: "EXIF Remover" })).toBeVisible();
  });

  test("takes ?q= from the Home search form", async ({ page }) => {
    await page.goto("/tools/?q=zzzz");
    await expect(page.locator("main").getByText("No tools found")).toBeVisible();
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the directory renders the full grouped list; search and theme degrade", async ({
    page,
  }) => {
    await page.goto("/tools/");
    await expect(page.locator("main").getByRole("link", { name: "EXIF Remover" })).toBeVisible();
    // The theme toggles stay hidden; the page follows the OS setting.
    await expect(page.locator("[data-theme-toggle]:visible")).toHaveCount(0);
    if (!isMobile(page)) {
      // The header search is a link to the directory.
      await expect(page.locator("a[data-search-open]")).toHaveAttribute("href", "/tools/");
    }
  });

  test("the Home search form submits to the directory", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("form[role=search]").first()).toHaveAttribute("action", "/tools/");
  });
});

test.describe("theme", () => {
  test("the bootstrap script is first in head, before any stylesheet", async ({ page }) => {
    const response = await page.goto("/");
    const html = (await response?.text()) ?? "";
    const head = html.slice(0, html.indexOf("</head>"));
    const script = head.indexOf("<script>try{var t=localStorage");
    expect(script).toBeGreaterThan(0);
    const stylesheet = head.search(/<link[^>]+stylesheet|<style/);
    expect(stylesheet === -1 || script < stylesheet).toBe(true);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`Light, Dark and System under the ${scheme} OS setting`, async ({ page }) => {
      test.skip(
        isMobile(page),
        "the header toggle is in the mobile menu; the footer one is tested",
      );
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      const footer = page.locator("footer fieldset[data-theme-toggle]");
      await expect(footer).toBeVisible();
      for (const choice of ["Dark", "Light", "System"] as const) {
        await footer.getByRole("radio", { name: choice, exact: true }).check();
        const attr = await page.locator("html").getAttribute("data-theme");
        const stored = await page.evaluate((key) => localStorage.getItem(key), THEME_STORAGE_KEY);
        if (choice === "System") {
          expect(attr).toBeNull();
          expect(stored).toBeNull();
        } else {
          expect(attr).toBe(choice.toLowerCase());
          expect(stored).toBe(choice.toLowerCase());
        }
      }
    });
  }

  test("a stored choice applies before first paint on reload", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await page.evaluate((key) => localStorage.setItem(key, "dark"), THEME_STORAGE_KEY);
    // Record data-theme at the first point any later script can see the document.
    await page.addInitScript(() => {
      document.addEventListener("readystatechange", () => {
        if (document.readyState === "interactive") {
          (window as unknown as { early: string | null }).early =
            document.documentElement.getAttribute("data-theme");
        }
      });
    });
    await page.reload();
    expect(await page.evaluate(() => (window as unknown as { early: string | null }).early)).toBe(
      "dark",
    );
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe("rgb(0, 0, 0)");
  });

  test("radiogroup keyboard: arrow keys move and select", async ({ page }) => {
    test.skip(isMobile(page), "desktop footer layout");
    await page.goto("/");
    // The toggles are revealed when the browser is idle (src/scripts/chrome.ts).
    await expect(page.locator("footer fieldset[data-theme-toggle]")).toBeVisible();
    const system = page.locator("footer input[value=system]");
    await system.focus();
    await page.keyboard.press("ArrowLeft");
    const checked = await page.locator("footer input[type=radio]:checked").getAttribute("value");
    expect(["light", "dark"]).toContain(checked);
    expect(await page.locator("html").getAttribute("data-theme")).toBe(checked);
  });

  test("blocked storage leaves the OS setting without errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await page.goto("/");
    expect(await page.locator("html").getAttribute("data-theme")).toBeNull();
    expect(errors).toEqual([]);
  });
});

test.describe("header and language switcher", () => {
  test("the search dialog opens from the trigger and returns focus on Escape", async ({ page }) => {
    await page.goto("/exif-remover/");
    const trigger = page.locator("a[data-search-open]");
    // The header script loads when the browser is idle (src/scripts/chrome.ts).
    await expect(trigger).toHaveAttribute("role", "button");
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Search tools" });
    await expect(dialog).toBeVisible();
    await page.keyboard.type("exif");
    await expect(dialog.getByRole("link", { name: /EXIF Remover/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("the search results stay in a template until the dialog first opens", async ({ page }) => {
    await page.goto("/mortgage-calculator/");
    const trigger = page.locator("a[data-search-open]");
    await expect(trigger).toHaveAttribute("role", "button");
    // Template content is not part of the document, so a selector does not reach it.
    await expect(page.locator("[data-search-id]")).toHaveCount(0);
    const live = await page
      .locator("template[data-search-template]")
      .evaluate(
        (node) => (node as HTMLTemplateElement).content.querySelectorAll("[data-search-id]").length,
      );
    expect(live).toBeGreaterThan(0);
    await trigger.click();
    await expect(page.locator("#search-dialog-results [data-search-id]")).toHaveCount(live);
    await expect(page.locator("[data-search-id]")).toHaveCount(live);
  });

  test("text typed before the results load is filtered once they do", async ({ page }) => {
    await page.goto("/licenses/");
    const trigger = page.locator("a[data-search-open]");
    await expect(trigger).toHaveAttribute("role", "button");
    // Hold the results chunk back until the query is typed.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/_astro\/search\.[^/]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await trigger.click();
    await page.keyboard.type("exif");
    await expect(page.locator("#search-dialog-results [data-search-id]")).toHaveCount(0);
    release();
    const dialog = page.getByRole("dialog", { name: "Search tools" });
    await expect(dialog.getByRole("link", { name: /EXIF Remover/ })).toBeVisible();
    await expect(dialog.locator("li[data-search-id]:not([hidden])")).toHaveCount(1);
  });

  test('"/" opens the search from outside a field', async ({ page }) => {
    await page.goto("/licenses/");
    await expect(page.locator("a[data-search-open]")).toHaveAttribute("role", "button");
    await page.locator("body").press("/");
    await expect(page.getByRole("dialog", { name: "Search tools" })).toBeVisible();
    await expect(page.locator("#search-dialog-input")).toBeFocused();
  });

  test('"/" focuses the page\'s own search on Home', async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("a[data-search-open]")).toHaveAttribute("role", "button");
    await page.locator("body").press("/");
    await expect(page.locator("#home-search")).toBeFocused();
  });

  test("links the Arabic counterpart, or else the Arabic home, once Arabic is published", async ({
    page,
  }) => {
    for (const [path, arabic] of [
      ["/", "/ar/"],
      ["/loan-calculator/", "/ar/loan-calculator/"],
      ["/finance/", "/ar/finance/"],
      ["/business/", "/ar/business/"],
      ["/profit-margin-calculator/", "/ar/profit-margin-calculator/"],
      ["/markup-calculator/", "/ar/markup-calculator/"],
      ["/break-even-calculator/", "/ar/break-even-calculator/"],
      ["/roi-calculator/", "/ar/roi-calculator/"],
      ["/compound-interest-calculator/", "/ar/compound-interest-calculator/"],
      ["/vat-calculator/", "/ar/vat-calculator/"],
      ["/investment-calculator/", "/ar/"],
      ["/privacy/", "/ar/"],
    ] as const) {
      await page.goto(path);
      const links = page.locator('a[hreflang="ar"][lang="ar"]');
      expect(await links.count(), path).toBeGreaterThan(0);
      for (const link of await links.all()) await expect(link).toHaveAttribute("href", arabic);
    }
  });
});

// Header v2: one disclosure per live hub, a native popover sheet on phones, sticky.
const CATEGORIES = [
  "Finance",
  "Business",
  "Image",
  "QR codes",
  "Text",
  "Date and time",
  "School",
] as const;

/** The header script starts when the browser is idle (src/scripts/chrome.ts). */
const chromeReady = (page: Page) =>
  expect(page.locator("a[data-search-open]")).toHaveAttribute("role", "button");

/** A category's summary and its details element in the phone sheet. */
const category = (page: Page, name: string) => {
  const details = page
    .locator("#site-nav details.category")
    .filter({ has: page.locator("> summary", { hasText: name }) });
  return { summary: details.locator("> summary"), details };
};

/** The bar's Tools menu: its summary, details element and panel. */
const toolsMenu = (page: Page) => {
  const details = page.locator("#site-nav details.tools-menu");
  return { summary: details.locator("> summary"), details, panel: details.locator(".mega") };
};

/** One category's group in the Tools panel. */
const group = (page: Page, name: string) =>
  toolsMenu(page)
    .panel.locator(".group")
    .filter({ has: page.locator(".hub-name", { hasText: name }) });

test.describe("header navigation, desktop", () => {
  test.skip(({ isMobile }) => isMobile, "the phone sheet has its own tests");

  test("one Tools menu lists every live hub with its hub link and tools", async ({ page }) => {
    await page.goto("/licenses/");
    await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
    // The bar holds Tools and the links, whatever the number of hubs; the sheet's accordions
    // are not rendered.
    await expect(page.locator("#site-nav summary:visible")).toHaveText(["Tools"]);
    await expect(page.locator("#site-nav details.category").first()).toBeHidden();
    expect(await page.locator("[role=menu], [role=menuitem]").count()).toBe(0);
    const { summary, panel } = toolsMenu(page);
    // Closed, the panel's links are neither shown nor reachable.
    await expect(panel).toBeHidden();
    await summary.click();
    await expect(panel).toBeVisible();
    await expect(panel.locator(".hub-name")).toHaveText([...CATEGORIES]);
    const qr = group(page, "QR codes");
    await expect(qr.locator("a.hub-link")).toHaveAttribute("href", "/qr/");
    // The link's text is the category name; the count sits beside it.
    await expect(qr.locator("a.hub-link")).toHaveText("QR codes");
    await expect(qr.locator(".hub > .hub-text > .count")).toHaveText("4 tools");
    const hub = await qr.locator(".hub").boundingBox();
    expect(hub?.height).toBeGreaterThanOrEqual(44);
    // The stretched link covers the row: a click on the count follows it.
    const count = await qr.locator(".hub .count").boundingBox();
    const hit = await page.evaluate(
      ([x, y]) =>
        document
          .elementFromPoint(x ?? 0, y ?? 0)
          ?.closest("a")
          ?.getAttribute("href"),
      [(count?.x ?? 0) + 2, (count?.y ?? 0) + 2],
    );
    expect(hit).toBe("/qr/");
    await expect(qr.locator("a.tool-link")).toHaveCount(4);
    // The same links as the phone sheet, every live tool once, in rows of at least 36 px.
    const hrefs = (selector: string) =>
      page
        .locator(selector)
        .evaluateAll((links) => links.map((link) => link.getAttribute("href")).sort());
    const inBar = await hrefs("#site-nav .mega a");
    expect(inBar).toEqual(await hrefs("#site-nav details.category a"));
    expect(new Set(inBar).size).toBe(inBar.length);
    const row = await panel.locator("a.tool-link").first().boundingBox();
    expect(row?.height).toBeGreaterThanOrEqual(36);
    // Spans the bar's content width, under the bar.
    const bar = await page.locator(".site-header .inner").boundingBox();
    const box = await panel.boundingBox();
    expect(Math.abs((box?.x ?? 0) - (bar?.x ?? 0))).toBeLessThan(2);
    expect(Math.abs((box?.width ?? 0) - (bar?.width ?? 0))).toBeLessThan(2);
    await expectNoAxeViolations(page, { legacy: true, targetSize: true });
  });

  test("the Tools panel stays inside the viewport at 768, 1024 and 1280 px", async ({ page }) => {
    await expectToolsPanelInViewport(page, "/licenses/");
  });

  test("Escape closes the open menu and returns focus to its summary", async ({ page }) => {
    await page.goto("/licenses/");
    await chromeReady(page);
    const { summary, details } = toolsMenu(page);
    await summary.click();
    await expect(details).toHaveAttribute("open", "");
    await details.locator("a.tool-link").first().focus();
    await page.keyboard.press("Escape");
    await expect(details).not.toHaveAttribute("open", "");
    await expect(summary).toBeFocused();
  });

  test("an outside click closes it", async ({ page }) => {
    await page.goto("/licenses/");
    await chromeReady(page);
    const { summary, details } = toolsMenu(page);
    await summary.click();
    await expect(details).toHaveAttribute("open", "");
    // Outside the menu: the footer (the open panel covers the top of main).
    await page.locator("footer").click({ position: { x: 5, y: 5 } });
    await expect(details).not.toHaveAttribute("open", "");
  });

  test("works with the keyboard: Enter opens, Tab walks the links, leaving closes", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "WebKit skips links on Tab by default");
    await page.goto("/licenses/");
    await chromeReady(page);
    const { summary, details, panel } = toolsMenu(page);
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(details).toHaveAttribute("open", "");
    await page.keyboard.press("Tab");
    await expect(group(page, "Finance").locator("a.hub-link")).toBeFocused();
    const stops = await panel.locator("a").count();
    for (let i = 1; i < stops; i += 1) await page.keyboard.press("Tab");
    await expect(panel.locator("a").last()).toBeFocused();
    // The next stop is the next bar link; the menu left behind closes.
    await page.keyboard.press("Tab");
    await expect(page.locator("#site-nav a.nav-link").first()).toBeFocused();
    await expect(details).not.toHaveAttribute("open", "");
  });

  test("opens on hover after a short delay; a click pins it; leaving closes it", async ({
    page,
  }) => {
    await page.goto("/licenses/");
    await chromeReady(page);
    const { summary, details, panel } = toolsMenu(page);
    // Away from the header and the panel (which covers the top of main).
    const away = () => page.mouse.move(5, (page.viewportSize()?.height ?? 720) - 5);
    await summary.hover();
    await expect(details).toHaveAttribute("open", "");
    // The pointer crosses the gap from the trigger into the panel without closing it.
    const from = await summary.boundingBox();
    const to = await panel.locator("a.tool-link").first().boundingBox();
    await page.mouse.move((from?.x ?? 0) + 10, (from?.y ?? 0) + (from?.height ?? 0) / 2);
    await page.mouse.move((to?.x ?? 0) + 10, (to?.y ?? 0) + 10, { steps: 10 });
    await page.waitForTimeout(400);
    await expect(details).toHaveAttribute("open", "");
    await away();
    await expect(details).not.toHaveAttribute("open", "");
    // Opened by hover, a click keeps it open instead of closing it.
    await summary.hover();
    await expect(details).toHaveAttribute("open", "");
    await summary.click();
    await away();
    await page.waitForTimeout(400);
    await expect(details).toHaveAttribute("open", "");
  });

  test("marks the current page and Tools", async ({ page }) => {
    await page.goto("/exif-remover/");
    const { details } = toolsMenu(page);
    await expect(details).toHaveAttribute("data-current", "");
    await expect(details.locator('a[aria-current="page"]')).toHaveAttribute(
      "href",
      "/exif-remover/",
    );
    await page.goto("/licenses/");
    await expect(toolsMenu(page).details).not.toHaveAttribute("data-current", "");
  });
});

test.describe("header navigation, phone sheet", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the Menu button opens a full-height sheet with category accordions", async ({ page }) => {
    await page.goto("/licenses/");
    await chromeReady(page);
    const button = page.getByRole("button", { name: "Menu" });
    const sheet = page.locator("#site-nav");
    await expect(sheet).toBeHidden();
    await button.click();
    await expect(sheet).toBeVisible();
    // The page behind neither scrolls nor takes focus.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      "hidden",
    );
    await expect(page.locator("main")).toHaveCSS("visibility", "hidden");
    const finance = category(page, "Finance");
    const image = category(page, "Image");
    await finance.summary.click();
    await expect(finance.details.locator("a.tool-link").first()).toBeVisible();
    await image.summary.click();
    await expect(image.details).toHaveAttribute("open", "");
    await expect(finance.details).not.toHaveAttribute("open", "");
    // Thumb-sized rows.
    const row = await image.details.locator("a.tool-link").first().boundingBox();
    expect(row?.height).toBeGreaterThanOrEqual(48);
    await expectNoAxeViolations(page, { legacy: true, targetSize: true });
    // Escape closes the open accordion, then the sheet, and focus goes back to the button.
    await image.details.locator("a.tool-link").first().focus();
    await page.keyboard.press("Escape");
    await expect(image.summary).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
    await expect(page.locator("main")).toHaveCSS("visibility", "visible");
  });

  test("an accordion left open in the closed sheet doesn't take Escape", async ({ page }) => {
    await page.goto("/licenses/");
    await chromeReady(page);
    await page.getByRole("button", { name: "Menu" }).click();
    const finance = category(page, "Finance");
    await finance.summary.click();
    await expect(finance.details).toHaveAttribute("open", "");
    await page.locator("#site-nav").evaluate((nav) => (nav as HTMLElement).hidePopover());
    // Registered after the header's listener, so it sees whether the header took the key.
    await page.evaluate(() => {
      document.addEventListener("keydown", (event) => {
        (window as unknown as { prevented: boolean }).prevented = event.defaultPrevented;
      });
    });
    await page.locator("main h1").click();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => (window as unknown as { prevented: boolean }).prevented)).toBe(
      false,
    );
  });

  test("a link in the sheet navigates", async ({ page }) => {
    await page.goto("/licenses/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator("#site-nav").getByRole("link", { name: "All tools" }).click();
    await expect(page).toHaveURL(/\/tools\/$/);
  });
});

test.describe("sticky header", () => {
  test("stays at the top while scrolling, with no layout shift", async ({ page }) => {
    await page.goto("/privacy/");
    await page.evaluate(() => window.scrollTo(0, 1200));
    await expect
      .poll(() => page.locator(".site-header").evaluate((el) => el.getBoundingClientRect().top))
      .toBe(0);
    await expect(page.locator(".site-header a.home")).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    const shift = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let total = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              total += (entry as PerformanceEntry & { value: number }).value;
            }
          }).observe({ type: "layout-shift", buffered: true });
          window.scrollTo(0, 2000);
          setTimeout(() => resolve(total), 500);
        }),
    );
    expect(shift).toBe(0);
  });

  test("an in-page anchor lands below the header, not under it", async ({ page }) => {
    await page.goto("/privacy/");
    const id = await page.locator("main h2[id]").last().getAttribute("id");
    await page.goto(`/privacy/#${id}`);
    const header = await page.locator(".site-header").boundingBox();
    await expect
      .poll(async () => (await page.locator(`[id="${id}"]`).boundingBox())?.y ?? 0)
      .toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0));
  });
});

test.describe("search dialog", () => {
  const openSearch = async (page: Page) => {
    await page.goto("/licenses/");
    await chromeReady(page);
    await page.locator("a[data-search-open]").click();
    const dialog = page.getByRole("dialog", { name: "Search tools" });
    await expect(dialog).toBeVisible();
    await expect(page.locator("#search-dialog-input")).toBeFocused();
    return dialog;
  };

  test("lists every tool by category, filters, marks the match and announces the count", async ({
    page,
  }) => {
    const dialog = await openSearch(page);
    await expect(dialog.getByRole("group")).toHaveCount(CATEGORIES.length);
    await expect(dialog.locator("li:not([hidden])")).toHaveCount(
      await page.locator("#site-nav details.category a.tool-link").count(),
    );
    await page.keyboard.type("qr");
    await expect(dialog.locator("li:not([hidden])")).toHaveCount(4);
    await expect(dialog.getByRole("group", { name: "QR codes" })).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Finance" })).toBeHidden();
    await expect(dialog.locator("mark").first()).toHaveText(/qr/i);
    await expect(dialog.getByRole("status")).toHaveText("4 tools found.");
    await expectNoAxeViolations(page, { legacy: true, targetSize: true });
  });

  test("arrow keys move through the results; Enter opens one", async ({ page }) => {
    const dialog = await openSearch(page);
    await page.keyboard.type("png");
    // The results behavior loads on first use; wait until it has filtered.
    await expect(dialog.getByRole("status")).toHaveText(/tools found/);
    const links = dialog.locator("li:not([hidden]) > a");
    await page.keyboard.press("ArrowDown");
    await expect(links.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(page.locator("#search-dialog-input")).toBeFocused();
    const href = await links.first().getAttribute("href");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });

  test("typing on a result goes back to the field", async ({ page }) => {
    const dialog = await openSearch(page);
    await page.keyboard.type("loan");
    await expect(dialog.getByRole("status")).toHaveText(/tools found/);
    await page.keyboard.press("ArrowDown");
    await expect(dialog.locator("li:not([hidden]) > a").first()).toBeFocused();
    await page.keyboard.type("s");
    await expect(page.locator("#search-dialog-input")).toBeFocused();
    await expect(page.locator("#search-dialog-input")).toHaveValue("loans");
  });

  test("the clear button empties the field; Escape and Close return focus", async ({ page }) => {
    const dialog = await openSearch(page);
    const clear = dialog.getByRole("button", { name: "Clear search" });
    await expect(clear).toBeHidden();
    await page.keyboard.type("zzzq");
    await expect(dialog.getByText("No tools found")).toBeVisible();
    await expect(dialog.getByRole("status")).toHaveText("No tools match your search.");
    await expect(dialog.getByRole("link", { name: "Browse all tools" })).toHaveAttribute(
      "href",
      "/tools/",
    );
    // Every control is at least 24 px (WCAG 2.5.8).
    for (const name of ["Clear search", "Close search"]) {
      const box = await dialog.getByRole("button", { name }).boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(24);
    }
    await clear.click();
    await expect(page.locator("#search-dialog-input")).toHaveValue("");
    await expect(page.locator("#search-dialog-input")).toBeFocused();
    await expect(dialog.getByText("No tools found")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("a[data-search-open]")).toBeFocused();
    await page.locator("a[data-search-open]").click();
    await dialog.getByRole("button", { name: "Close search" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("a[data-search-open]")).toBeFocused();
  });

  test("fits 320 px, left to right and right to left", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const dir of ["ltr", "rtl"]) {
      const dialog = await openSearch(page);
      await page.evaluate((value) => document.documentElement.setAttribute("dir", value), dir);
      await page.keyboard.type("compound interest");
      await expect(dialog.locator("li:not([hidden])")).toHaveCount(1);
      const fits = await dialog.evaluate((el) => {
        const width = document.documentElement.clientWidth;
        return [...el.querySelectorAll("*")].every((node) => {
          const box = node.getBoundingClientRect();
          return box.width === 0 || (box.left >= -1 && box.right <= width + 1);
        });
      });
      expect(fits, dir).toBe(true);
      await expect(dialog.getByRole("button", { name: "Close search" })).toBeInViewport();
    }
  });
});

test.describe("footer", () => {
  test("links only published pages", async ({ page }) => {
    await page.goto("/");
    const hrefs = await page
      .locator("footer a[href^='/']")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of new Set(hrefs)) {
      const response = await page.request.get(href);
      expect(response.status(), href).toBe(200);
    }
  });

  test("has the three tiers and the studio link", async ({ page }) => {
    await page.goto("/");
    const footer = page.locator("footer.site-footer");
    await expect(footer.getByRole("navigation", { name: "Tools by category" })).toBeVisible();
    await expect(footer.getByText("Processed on your device. Never uploaded.")).toBeVisible();
    await expect(footer.getByRole("link", { name: "Avelqor", exact: true })).toHaveAttribute(
      "href",
      "https://avelqor.com",
    );
  });
});

test.describe("404", () => {
  test("answers 404 with search and links, no ads", async ({ page }) => {
    const response = await page.goto("/no-such-page/");
    expect(response?.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText("Page not found");
    await expect(page.locator("main form[role=search]")).toHaveAttribute("action", "/tools/");
    await expect(page.locator("main").getByRole("link", { name: "All tools" })).toBeVisible();
    await expect(page.locator("[data-ad-slot], .ad-slot")).toHaveCount(0);
  });
});

test.describe("accessibility", () => {
  for (const path of ["/", "/tools/", "/exif-remover/", "/licenses/", "/privacy/", "/cookies/"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} has no axe violations (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expectNoAxeViolations(page, { legacy: true });
      });
    }
  }

  test("the skip link is the first tab stop and moves focus to main", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "WebKit skips links on Tab by default");
    await page.goto("/tools/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });
});

// The text pages: published, linked from the footer under their labels, and
// the author page that every tool page's Person node points to.
const TEXT_PAGES = [
  { path: "/about/", h1: "About Avelqor Tools", link: "About" },
  { path: "/who-built-this/", h1: "Who built this", link: "Who built this" },
  { path: "/contact/", h1: "Contact", link: "Contact" },
  { path: "/methodology/", h1: "Methodology", link: "Methodology" },
  { path: "/privacy/", h1: "Privacy Policy", link: "Privacy Policy" },
  { path: "/terms/", h1: "Terms of Use", link: "Terms of Use" },
  { path: "/cookies/", h1: "Cookies", link: "Cookies" },
] as const;

test.describe("text pages", () => {
  for (const { path, h1, link } of TEXT_PAGES) {
    test(`${path} is published and linked from the footer`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("h1")).toHaveText(h1);
      await expect(page.locator("time[datetime]").first()).toBeAttached();
      await expect(
        page.locator("footer.site-footer nav").getByRole("link", { name: link, exact: true }),
      ).toHaveAttribute("href", path);
    });
  }

  test("/methodology/ has its own title", async ({ page }) => {
    await page.goto("/methodology/");
    await expect(page).toHaveTitle("Methodology: How Avelqor Tools Calculates Results");
  });

  test("the Terms' Licenses link resolves to the generated Licenses page", async ({ page }) => {
    await page.goto("/terms/");
    const link = page.locator("main").getByRole("link", { name: "Licenses page", exact: true });
    await expect(link).toHaveAttribute("href", "/licenses/");
    await link.click();
    await expect(page).toHaveURL(/\/licenses\/$/);
    await expect(page.locator("h1")).toHaveText("Licenses");
    await expect(page.locator("[data-source-link]").first()).toBeAttached();
  });

  test("the footer credits the publisher by name and links the studio", async ({ page }) => {
    await page.goto("/");
    const year = new Date().getFullYear();
    await expect(page.locator("footer .copyright")).toHaveText(
      `© ${year} Suliaman İbrahim (Avelqor)`,
    );
  });

  test("a tool page's Person @id resolves to Who built this and its ProfilePage", async ({
    page,
  }) => {
    type Node = Record<string, unknown>;
    const graph = async (): Promise<Node[]> =>
      JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "")[
        "@graph"
      ];
    await page.goto("/exif-remover/");
    const person = (await graph()).find((node) => node["@type"] === "Person");
    expect(person?.["@id"]).toMatch(/\/who-built-this\/#person$/);

    const response = await page.goto(new URL(String(person?.["url"])).pathname);
    expect(response?.status()).toBe(200);
    const profile = (await graph()).find((node) => node["@type"] === "ProfilePage");
    expect(profile?.["mainEntity"]).toEqual({ "@id": person?.["@id"] });
  });
});

test("dist/ holds no dev fixture and no unreviewed Arabic page", () => {
  // The reviewed Arabic pages only: the home, the finance hub and the loan calculator, the
  // business hub and its four tools, the ROI and compound interest calculators.
  // Never the investment calculator, a finance tool not yet translated.
  expect(readdirSync("dist/ar").toSorted()).toEqual([
    "break-even-calculator",
    "business",
    "compound-interest-calculator",
    "finance",
    "index.html",
    "loan-calculator",
    "markup-calculator",
    "profit-margin-calculator",
    "roi-calculator",
    "vat-calculator",
  ]);
  expect(existsSync("dist/blog")).toBe(false);
  const all = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? all(join(dir, entry.name)) : [join(dir, entry.name)],
    );
  for (const file of all("dist").filter((name) => name.endsWith(".html"))) {
    const html = readFileSync(file, "utf8");
    expect(html, file).not.toContain("Sample tool");
    expect(html, file).not.toContain("Dev fixture");
    // The dev fixtures' Arabic sample text (island-samples.ts, ui.ar.sample.json).
    expect(html, file).not.toContain("نص تجريبي");
    expect(html, file).not.toContain("نموذج للتطوير");
  }
});

// The Arabic home and hubs: built, right to left, in Arabic, listing only the tools
// published in Arabic, every link resolving (scripts/link-check.ts checks the same at build time).
const ARABIC_PAGES = [
  "/ar/",
  "/ar/finance/",
  "/ar/loan-calculator/",
  "/ar/business/",
  "/ar/profit-margin-calculator/",
  "/ar/markup-calculator/",
  "/ar/break-even-calculator/",
  "/ar/roi-calculator/",
  "/ar/compound-interest-calculator/",
  "/ar/vat-calculator/",
];
/** A tool each page lists, with its Arabic name. */
const LISTED: Readonly<Record<string, readonly [string, string]>> = {
  "/ar/": ["/ar/loan-calculator/", "حاسبة القرض والتمويل"],
  "/ar/finance/": ["/ar/compound-interest-calculator/", "حاسبة الفائدة المركبة"],
  "/ar/business/": ["/ar/profit-margin-calculator/", "حاسبة هامش الربح"],
};
test.describe("Arabic home and hubs", () => {
  for (const [path, [listed, name]] of Object.entries(LISTED)) {
    test(`${path} is built right to left in Arabic and its links resolve`, async ({
      page,
      request,
    }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/[؀-ۿ]/);

      // Its Arabic tool pages are listed, in Arabic; no English tool is listed as Arabic.
      const main = page.locator("main");
      await expect(main.locator(`a[href="${listed}"]`).first()).toBeVisible();
      await expect(main).toContainText(name);
      const toolLinks = await main
        .locator("a[href]")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
      for (const href of toolLinks.filter((href) => href.startsWith("/ar/")))
        expect(ARABIC_PAGES, href).toContain(href);

      // Every same-site link on the page answers 200.
      const hrefs = await page
        .locator("a[href^='/']")
        .evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute("href") ?? ""))]);
      for (const href of hrefs.filter((href) => !href.startsWith("/#") && href !== "")) {
        const target = await request.get(href.split("#")[0] ?? href);
        expect(target.status(), href).toBe(200);
      }

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await expectNoAxeViolations(page);
      expect(problems).toEqual([]);
    });
  }
});
