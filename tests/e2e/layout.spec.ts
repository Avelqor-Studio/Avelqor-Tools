/// <reference types="node" />
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { arabicFontUrl, latinFontUrl } from "../../src/config/fonts";
import { ANALYTICS_TOKEN } from "../../src/config/site";
import { THEME_SCRIPT, THEME_SCRIPT_HASH } from "../../src/config/theme";
import { BEACON_SRC } from "../../src/scripts/analytics";
import { parseTokens, resolve, SCHEMES, toHex } from "../../src/styles/contrast";
import { expect, test } from "./fixtures";

// BaseLayout on the built home page, served by the Pages runtime with public/_headers.

// Not in lib.dom yet.
type LayoutShift = PerformanceEntry & {
  value: number;
  hadRecentInput: boolean;
  sources: { node: Node | null }[];
};

interface Recorded {
  violations: string[];
  loadFired: boolean;
  beaconAddedAfterLoad: boolean | null;
  cls: number;
  headerCls: number;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((beaconSrc) => {
    const store: Recorded = {
      violations: [],
      loadFired: false,
      beaconAddedAfterLoad: null,
      cls: 0,
      headerCls: 0,
    };
    (window as unknown as { recorded: Recorded }).recorded = store;
    document.addEventListener("securitypolicyviolation", (event) => {
      store.violations.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
    window.addEventListener("load", () => {
      store.loadFired = true;
    });
    new MutationObserver(() => {
      if (
        store.beaconAddedAfterLoad === null &&
        document.querySelector(`script[src="${beaconSrc}"]`)
      )
        store.beaconAddedAfterLoad = store.loadFired;
    }).observe(document, { childList: true, subtree: true });
    if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as LayoutShift[]) {
          if (entry.hadRecentInput) continue;
          store.cls += entry.value;
          const header = document.querySelector("header");
          if (entry.sources.some((source) => source.node && header?.contains(source.node)))
            store.headerCls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    }
  }, BEACON_SRC);
});

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { recorded: Recorded }).recorded);

test("has landmarks, a working skip link, the logo and no axe violations", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();

  const logo = page.getByRole("banner").getByRole("link", { name: "Avelqor Tools" });
  await expect(logo).toHaveAttribute("href", "/");
  const img = logo.locator("img:visible");
  await expect(img).toHaveCount(1);
  await expect(img).toHaveAttribute("alt", "Avelqor Tools");
  await expect(img).toHaveAttribute("width", "168");
  await expect(img).toHaveAttribute("height", "49");
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);

  // The footer links the studio and only published pages: every text page is
  // published, so each is linked once.
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Avelqor", exact: true })).toHaveAttribute(
    "href",
    "https://avelqor.com",
  );
  for (const [name, href] of [
    ["About", "/about/"],
    ["Who built this", "/who-built-this/"],
    ["Contact", "/contact/"],
    ["Methodology", "/methodology/"],
    ["Privacy Policy", "/privacy/"],
    ["Terms of Use", "/terms/"],
    ["Cookies", "/cookies/"],
    ["Licenses", "/licenses/"],
  ] as const) {
    await expect(footer.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test("the skip link is the first tab stop and moves focus to main", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "WebKit skips links on Tab by default");
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  // Sequential focus continues after the header, not at the logo.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.closest("main, footer") != null)).toBe(
    true,
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`underlines the inline studio link but not the nav links (WCAG 1.4.1, ${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)).toBe(
      colorScheme === "dark",
    );
    const decoration = (el: Element) => getComputedStyle(el).textDecorationLine;

    const credit = page.getByRole("contentinfo").locator(".copyright a");
    await expect(credit).toHaveCount(1);
    expect(await credit.evaluate(decoration)).toContain("underline");

    const navLinks = page.locator("header nav a:visible, footer nav a");
    expect(await navLinks.count()).toBeGreaterThan(0);
    for (const link of await navLinks.all()) {
      expect(await link.evaluate(decoration), await link.innerText()).toBe("none");
    }
  });
}

const nextFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

for (const colorScheme of ["light", "dark"] as const) {
  test(`shows the ${colorScheme} header logo for the OS setting and an explicit theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    // One export per theme; the other is not rendered (Logo.astro). An explicit choice wins over
    // the OS setting, so the logo always matches the page. The header shows the mark at
    // 480 px and below and the full logo above.
    const visible = () => page.getByRole("banner").locator(".home img:visible");
    const narrow = (page.viewportSize()?.width ?? 0) <= 480;
    const expected = (theme: string) =>
      narrow
        ? new RegExp(`/brand/logo-mark-${theme}-(48x48|64x64|128x128)\\.webp$`)
        : new RegExp(`/brand/logo-full-${theme}-(168x49|336x98|504x147)\\.webp$`);
    await expect(visible()).toHaveCount(1);
    await expect
      .poll(() => visible().evaluate((el: HTMLImageElement) => el.currentSrc))
      .toMatch(expected(colorScheme));
    const other = colorScheme === "dark" ? "light" : "dark";
    await page.evaluate(
      (theme) => document.documentElement.setAttribute("data-theme", theme),
      other,
    );
    await expect
      .poll(() => visible().evaluate((el: HTMLImageElement) => el.currentSrc))
      .toMatch(expected(other));
  });
}

test("the header logo loads without shifting layout (CLS 0)", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "layout-shift entries are Chromium-only");
  // Hold the logo files back so the header first lays out without the image.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/brand/logo-*.webp", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await nextFrames(page);

  const header = page.getByRole("banner");
  const img = header.locator(".home .light img");
  expect(await img.evaluate((el: HTMLImageElement) => el.complete)).toBe(false);
  const before = await header.boundingBox();

  release();
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await nextFrames(page);

  expect(await header.boundingBox()).toEqual(before);
  expect((await recorded(page)).headerCls).toBe(0);
  // The full logo at 168 × 49 above 480 px, the 40 px mark at 480 px and below.
  const narrow = (page.viewportSize()?.width ?? 0) <= 480;
  const box = await img.boundingBox();
  expect(box?.width).toBeCloseTo(narrow ? 40 : 168, 1);
  expect(box?.height).toBeCloseTo(narrow ? 40 : 49, 1);
});

test("preloads only the Latin font and links the favicons and manifest", async ({ page }) => {
  await page.goto("/");
  const preloads = page.locator('link[rel="preload"]');
  await expect(preloads).toHaveCount(1);
  await expect(preloads).toHaveAttribute("href", latinFontUrl);
  await expect(preloads).toHaveAttribute("as", "font");
  await expect(preloads).toHaveAttribute("type", "font/woff2");
  await expect(preloads).toHaveAttribute("crossorigin", "");

  const hrefs = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  const manifestResponse = await page.request.get("/site.webmanifest");
  const manifest = (await manifestResponse.json()) as { icons: { src: string }[] };
  for (const href of [...hrefs, ...manifest.icons.map((icon) => icon.src)]) {
    expect((await page.request.get(href)).status(), href).toBe(200);
  }
  expect(hrefs).toContain("/site.webmanifest");
});

test("sets a theme-color per color scheme from --paper, the header and footer color", async ({
  page,
}) => {
  const themes = parseTokens(readFileSync("src/styles/tokens.css", "utf8"));
  await page.goto("/");
  const metas = await page
    .locator('meta[name="theme-color"]')
    .evaluateAll((tags) =>
      tags.map((tag) => [tag.getAttribute("media"), tag.getAttribute("content")?.toLowerCase()]),
    );
  expect(metas).toEqual(
    SCHEMES.map((scheme) => [
      `(prefers-color-scheme: ${scheme})`,
      themes[scheme].get("--paper")?.toLowerCase(),
    ]),
  );
  // The header and footer render that color in each scheme.
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    const [r, g, b] = resolve(themes[colorScheme], "var(--paper)").map((c) => Math.round(c * 255));
    for (const role of ["banner", "contentinfo"] as const) {
      await expect(page.getByRole(role), `${role} ${colorScheme}`).toHaveCSS(
        "background-color",
        `rgb(${r}, ${g}, ${b})`,
      );
    }
  }
});

for (const colorScheme of SCHEMES) {
  test(`applies an explicit theme over the ${colorScheme} OS setting`, async ({ page }) => {
    const themes = parseTokens(readFileSync("src/styles/tokens.css", "utf8"));
    // Raw color tokens: every value tokens.css sets per scheme; aliases follow them.
    const names = [...themes.light]
      .filter(([, value]) => value.startsWith("#"))
      .map(([name]) => name);
    // As #rrggbb: the minifier shortens values in the built CSS (#ffffff becomes #fff).
    const hex = (value: string) => toHex(resolve(new Map(), value));
    const expected = (scheme: (typeof SCHEMES)[number]) =>
      Object.fromEntries(names.map((name) => [name, hex(themes[scheme].get(name) ?? "")]));
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const read = async (theme: "light" | "dark" | null) => {
      const { tokens, colorScheme } = await page.evaluate(
        ({ theme, names }) => {
          const root = document.documentElement;
          if (theme === null) root.removeAttribute("data-theme");
          else root.dataset.theme = theme;
          const style = getComputedStyle(root);
          return {
            tokens: names.map((name) => [name, style.getPropertyValue(name).trim()] as const),
            colorScheme: style.colorScheme,
          };
        },
        { theme, names },
      );
      return {
        tokens: Object.fromEntries(tokens.map(([name, value]) => [name, hex(value)])),
        colorScheme,
      };
    };
    expect(await read(null)).toEqual({ tokens: expected(colorScheme), colorScheme: "light dark" });
    expect(await read("light")).toEqual({ tokens: expected("light"), colorScheme: "light" });
    expect(await read("dark")).toEqual({ tokens: expected("dark"), colorScheme: "dark" });
  });
}

test("preloads Avelqor Arabic 400 on Arabic pages, after the Latin file", async ({ page }) => {
  await page.goto("/ar/");
  const preloads = page.locator('link[rel="preload"][as="font"]');
  expect(
    await preloads.evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
  ).toEqual([latinFontUrl, arabicFontUrl]);
  await expect(preloads.nth(1)).toHaveAttribute("type", "font/woff2");
  await expect(preloads.nth(1)).toHaveAttribute("crossorigin", "");
});

test("preloads the same Latin font file the @font-face rule serves", async ({ page }) => {
  await page.goto("/");
  const preload = await page.locator('link[rel="preload"][as="font"]').getAttribute("href");
  // Stylesheets as served: bundled files plus any CSS Astro inlined into the page.
  const sheetUrls = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  const css = [
    ...(await Promise.all(sheetUrls.map(async (url) => (await page.request.get(url)).text()))),
    ...(await page.locator("style").allTextContents()),
  ].join("\n");
  // The Latin face is the Avelqor Sans face whose unicode-range covers "A". The minifier rewrites
  // ranges (U+0000-00FF becomes U+??), so wildcards are expanded.
  const coversA = (range: string) =>
    range.split(",").some((part) => {
      const [start = "", end = start] = part.trim().replace(/^U\+/i, "").split("-");
      const from = Number.parseInt(start.replaceAll("?", "0"), 16);
      const to = Number.parseInt(end.replaceAll("?", "F"), 16);
      return from <= 0x41 && 0x41 <= to;
    });
  const latinSources = [...css.matchAll(/@font-face\s*{([^}]*)}/g)]
    .map((match) => match[1] ?? "")
    .filter(
      (face) =>
        /font-family:\s*"?Avelqor Sans"?\s*;/.test(face) &&
        coversA(/unicode-range:\s*([^;]+)/.exec(face)?.[1] ?? ""),
    )
    .map((face) => /src:\s*url\("?([^")]+)"?\)/.exec(face)?.[1]);
  expect(latinSources).toEqual([preload]);
  expect(preload).toBe(latinFontUrl);
});

test("ships the .figures utility with the slashed zero and tabular figures", async ({ page }) => {
  await page.goto("/");
  // The rule as parsed from the built CSS: [layer, font-feature-settings, font-variant-numeric].
  const rules = await page.evaluate(() => {
    const found: string[][] = [];
    const walk = (list: CSSRuleList, layer: string) => {
      for (const rule of list) {
        if (rule instanceof CSSLayerBlockRule) walk(rule.cssRules, rule.name);
        else if (rule instanceof CSSStyleRule && rule.selectorText === ".figures") {
          found.push([layer, rule.style.fontFeatureSettings, rule.style.fontVariantNumeric]);
        }
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules, "");
    return found;
  });
  expect(rules).toHaveLength(1);
  const [layer, features = "", numeric] = rules[0] ?? [];
  expect(layer).toBe("utilities");
  expect(features).toBe('"zero"');
  expect(numeric).toBe("tabular-nums");
});

test("sets code, kbd, samp and pre in the --font-mono stack", async ({ page }) => {
  const stack = parseTokens(readFileSync("src/styles/tokens.css", "utf8")).light.get("--font-mono");
  expect(stack).toBeDefined();
  await page.goto("/");
  const families = await page.evaluate(() =>
    ["code", "kbd", "samp", "pre"].map((tag) => {
      const element = document.body.appendChild(document.createElement(tag));
      const family = getComputedStyle(element).fontFamily;
      element.remove();
      return [tag, family];
    }),
  );
  // Engines differ in quoting family names when they serialize them.
  const normalize = (value = "") => value.replaceAll('"', "").replace(/\s+/g, " ").trim();
  for (const [tag, family] of families) expect(normalize(family), tag).toBe(normalize(stack));
});

test("loads the analytics beacon after the load event from a same-origin module", async ({
  page,
  beaconRequests,
}) => {
  // A page without an island, so the theme bootstrap is its only inline script.
  const response = await page.goto("/licenses/");

  // The loader is a bundled same-origin file. The only inline script is the theme bootstrap,
  // whose hash is in the policy; JSON data blocks never run.
  const inline = page.locator(
    'script:not([src]):not([type="application/ld+json"]):not([type="application/json"])',
  );
  await expect(inline).toHaveCount(1);
  expect(await inline.textContent()).toBe(THEME_SCRIPT);
  const loaderSrcs = await page
    .locator('script[type="module"][src]')
    .evaluateAll((scripts) => scripts.map((script) => script.getAttribute("src") ?? ""));
  const loaders: string[] = [];
  for (const src of loaderSrcs) {
    const body = await (await page.request.get(src)).text();
    if (!body.includes(BEACON_SRC)) continue;
    loaders.push(src);
    expect(body).toContain(ANALYTICS_TOKEN);
  }
  expect(loaders).toHaveLength(1);
  expect(loaders[0]).toMatch(/^\/_astro\/.+\.js$/);

  const beacon = page.locator(`script[src="${BEACON_SRC}"]`);
  await expect(beacon).toHaveAttribute(
    "data-cf-beacon",
    JSON.stringify({ token: ANALYTICS_TOKEN, spa: false }),
  );
  expect((await recorded(page)).beaconAddedAfterLoad).toBe(true);
  expect(beaconRequests).toEqual([BEACON_SRC]);

  // The enforced policy lets exactly the bootstrap, the loader and the beacon run.
  const policy = response?.headers()["content-security-policy"] ?? "";
  const directive = (name: string) =>
    policy
      .split(";")
      .map((part) => part.trim().split(/\s+/))
      .find(([key]) => key === name)
      ?.slice(1);
  expect(directive("script-src")).toEqual([
    "'self'",
    THEME_SCRIPT_HASH,
    "https://static.cloudflareinsights.com",
  ]);
  expect(directive("connect-src")).toEqual(["'self'", "https://cloudflareinsights.com"]);
  expect(response?.headers()["content-security-policy-report-only"]).toBeUndefined();
  expect((await recorded(page)).violations).toEqual([]);
});
