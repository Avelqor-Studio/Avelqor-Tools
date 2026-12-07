/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoAxeViolations } from "./helpers/axe";
import { openQr } from "./helpers/qr";

// the Release 1 audit on every page dist/ holds (tools, hubs, Home, the text
// and legal pages, blog, search, 404), so a page added later is audited without editing this
// file. The engine-independent checks run in Chromium only: axe at both widths, the rest on
// the desktop project.

/** Every built HTML page under dist/, as `/<path>/`, plus a missing path for the 404 page. */
function pages(dir = "dist", prefix = "/"): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile() && entry.name === "index.html") return [prefix];
    if (!entry.isDirectory() || entry.name.startsWith("_")) return [];
    return pages(join(dir, entry.name), `${prefix}${entry.name}/`);
  });
}

const PAGES = [...pages(), "/no-such-page/"];

test("audits every built page", () => {
  // `pnpm test:e2e` builds dist/ before Playwright collects the tests.
  expect(PAGES.length).toBeGreaterThan(20);
});

/**
 * Opens `path` with its stylesheets applied. Under the parallel load of a full run the local
 * Pages server now and then drops a stylesheet request (the page then renders unstyled and
 * fails for the wrong reason), so a page whose stylesheet didn't apply is loaded again, twice
 * at most; a stylesheet that never applies still fails here, by name. Each reload is logged and
 * annotated on the test, so a flake that keeps coming back shows in the report.
 */
async function open(page: Page, path: string): Promise<void> {
  let missing: string[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      const note = `${path}: stylesheet not applied (${missing.join(", ")}), reload ${attempt}`;
      console.log(`[a11y] ${note}`);
      test.info().annotations.push({ type: "stylesheet reload", description: note });
    }
    await (attempt === 0 ? page.goto(path) : page.reload());
    missing = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")]
        .filter((link) => !link.sheet)
        .map((link) => link.href),
    );
    if (missing.length === 0) return;
  }
  throw new Error(`stylesheets not applied on ${path}: ${missing.join(", ")}`);
}

/**
 * Scrolls through the page and back, so each content-visibility: auto section is laid out once
 * and keeps its real size. Until then a section off screen takes its placeholder size and its
 * text, laid out but not painted, can overlap the boxes below it: target-size then measures
 * links against text nobody can see or tap.
 */
async function layOutEverySection(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const frames = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
      scrollTo(0, y);
      await frames();
    }
    scrollTo(0, 0);
    await frames();
  });
}

/**
 * Elements that stick out of the viewport sideways, as short selectors, or [] when it reflows.
 * A page that scrolls sideways fails even when every offender sits inside a scrolling or
 * clipping box (then the page width itself is reported).
 */
function overflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    if (scrollWidth <= width) return [];
    // Report the outermost offenders, skipping content inside a scroll container (tables).
    const scrolls = (el: Element | null): boolean => {
      for (let node = el?.parentElement; node && node !== document.body; node = node.parentElement)
        if (/auto|scroll|hidden|clip/.test(getComputedStyle(node).overflowX)) return true;
      return false;
    };
    const offenders = [...document.body.querySelectorAll("*")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.right > width + 1 || box.left < -1) && !scrolls(el);
      })
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`);
    return offenders.length > 0 ? offenders : [`page scrolls sideways: ${scrollWidth} > ${width}`];
  });
}

for (const path of PAGES) {
  test.describe(path, () => {
    test.skip(({ browserName }) => browserName !== "chromium", "engine-independent checks");

    for (const scheme of ["light", "dark"] as const) {
      test(`has no axe violations (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await open(page, path);
        await layOutEverySection(page);
        await expectNoAxeViolations(page, { legacy: true, targetSize: true });
      });
    }

    test.describe("desktop", () => {
      test.skip(({ isMobile }) => isMobile, "desktop project only");

      // WCAG 1.4.10: no sideways scrolling at 320 CSS px (400 % zoom of 1280), at 640 CSS px
      // (200 % zoom of 1280 × 800), at 320 px with the page forced right to left, and at 320 px
      // in the fallback font (a slow or failed font load; its metrics are wider).
      test("reflows at 320 px, at 200 % zoom and right to left", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await open(page, path);
        expect(await overflow(page), "320 px").toEqual([]);
        await page.setViewportSize({ width: 640, height: 400 });
        expect(await overflow(page), "200 % zoom").toEqual([]);
        await page.setViewportSize({ width: 320, height: 640 });
        await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
        expect(await overflow(page), "320 px, rtl").toEqual([]);
        await page.route(/\.woff2$/, (route) => route.abort());
        await open(page, path);
        expect(await overflow(page), "320 px, fallback font").toEqual([]);
      });

      // WCAG 2.4.3, 2.4.7, 2.4.11: the skip link comes first, tab order is the DOM order (no
      // positive tabindex), and every stop is visible on screen with a focus ring.
      test("has a visible, unobscured focus ring at every tab stop", async ({ page }) => {
        await open(page, path);
        expect(
          await page.locator("[tabindex]:not([tabindex^='-']):not([tabindex='0'])").count(),
        ).toBe(0);
        const problems: string[] = [];
        for (let stop = 0; stop < 250; stop += 1) {
          await page.keyboard.press("Tab");
          const seen = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return null;
            const name = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${[...el.classList].join(".")} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
            // A visually hidden control (a radio, a file input) shows its ring on its label.
            const target =
              el.matches("input") && el.getBoundingClientRect().width <= 1
                ? (el.closest("label") ??
                  (el.id ? document.querySelector(`label[for="${el.id}"]`) : null) ??
                  el)
                : el;
            const box = target.getBoundingClientRect();
            // A ring is an outline of at least 2 px or a box shadow in the focus color (--focus),
            // so a card's ordinary shadow doesn't count. It may sit on a card around the link
            // (`.tool-card:has(a:focus-visible)`).
            const probe = document.createElement("i");
            probe.style.color = "var(--focus)";
            document.body.append(probe);
            const focus = getComputedStyle(probe).color;
            probe.remove();
            let ring = false;
            for (let node: Element | null = target, up = 0; node && up < 4 && !ring; up += 1) {
              const style = getComputedStyle(node);
              ring =
                (style.outlineStyle !== "none" &&
                  Number.parseFloat(style.outlineWidth) >= 2 &&
                  style.outlineColor === focus) ||
                style.boxShadow.includes(focus);
              node = node.parentElement;
            }
            const x = Math.min(Math.max(box.left + box.width / 2, 0), innerWidth - 1);
            const y = Math.min(Math.max(box.top + box.height / 2, 0), innerHeight - 1);
            const hit = document.elementFromPoint(x, y);
            const shown =
              box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight;
            const covered =
              !hit || !(target.contains(hit) || hit.contains(target) || el.contains(hit));
            return { name, first: el.matches(".skip-link, [href='#main']"), ring, shown, covered };
          });
          if (!seen) break;
          if (stop === 0 && !seen.first)
            problems.push(`first stop is not the skip link: ${seen.name}`);
          if (!seen.ring) problems.push(`no focus ring: ${seen.name}`);
          if (!seen.shown) problems.push(`off screen: ${seen.name}`);
          else if (seen.covered) problems.push(`covered: ${seen.name}`);
        }
        expect(problems).toEqual([]);
      });
    });
  });
}

// Text alternatives (WCAG 1.1.1): the growth chart has a name, a description and the same
// numbers as a table; the QR preview is an image with a name once there is a code.
test.describe("text alternatives", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "engine-independent checks");

  for (const path of PAGES.filter((page) => /calculator\/$/.test(page))) {
    test(`${path}: every chart has a name, a description and a table`, async ({ page }) => {
      await open(page, path);
      const charts = await page.locator("figure.chart").all();
      if (path === "/compound-interest-calculator/") expect(charts.length).toBeGreaterThan(0);
      for (const chart of charts) {
        const plot = chart.locator("svg[role=img]");
        await expect(plot).toHaveAccessibleName(/\S/);
        await expect(plot).toHaveAccessibleDescription(/\d/);
        await expect(chart.locator("table caption")).toHaveText(/\S/);
        expect(await chart.locator("table tbody tr").count()).toBeGreaterThan(0);
      }
    });
  }

  test("the QR preview is a named image once there is a code", async ({ page }) => {
    await openQr(page, "/qr-code-generator/");
    const preview = page.locator(".preview");
    await page.getByLabel("Website address").fill("example.com");
    await expect(preview).toHaveAttribute("data-state", "code");
    await expect(
      page.getByRole("img", { name: "QR code for the content you entered" }),
    ).toBeVisible();
    await expect(preview.locator("svg")).toHaveAttribute("aria-hidden", "true");
    await page.getByLabel("Website address").fill("");
    await expect(preview).toHaveAttribute("data-state", "empty");
    await expect(preview).not.toHaveAttribute("role", "img");
  });
});

// The same reflow check once a file tool has a finished file and the QR panel is open: rows,
// downloads and the style controls appear only then.
test.describe("reflows at 320 px with results", () => {
  test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "desktop");

  const png = {
    name: "eiffel.png",
    mimeType: "image/png",
    buffer: readFileSync(
      new URL("../fixtures/images/synthetic/png-exif-xmp-icc.png", import.meta.url),
    ),
  };
  const TOOLS = [
    { path: "/resize-image/", width: "100", run: "Resize 1 image", done: "Resized 1 image." },
    { path: "/png-to-jpg/", run: "Convert 1 image", done: "Converted 1 image." },
    { path: "/exif-remover/", run: "Remove metadata", done: "Cleaned and verified 1 file." },
  ];
  for (const { path, width, run, done } of TOOLS) {
    test(`${path} with a finished file`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await open(page, path);
      await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
      await page.locator('input[type="file"]').setInputFiles([png]);
      if (width) await page.getByLabel("Width (px)").fill(width);
      await page.getByRole("button", { name: run, exact: true }).click();
      await expect(page.locator("[data-announcer]")).toHaveText(done);
      expect(await overflow(page)).toEqual([]);
    });
  }

  test("/resize-image/ keeps each mode label inside its segment", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, "/resize-image/");
    const spill = await page.locator(".segmented .choice").evaluateAll((labels) =>
      labels
        .filter((label) => {
          const box = label.getBoundingClientRect();
          const text = label.querySelector("span")?.getBoundingClientRect() ?? box;
          return text.left < box.left - 0.5 || text.right > box.right + 0.5;
        })
        .map((label) => label.textContent?.trim()),
    );
    expect(spill).toEqual([]);
  });

  test("/qr-code-generator/ with a code and the style panel open", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openQr(page, "/qr-code-generator/");
    await page.getByLabel("Website address").fill("example.com");
    await page.locator("summary", { hasText: "Colors, shapes and logo" }).click();
    await expect(page.getByRole("radiogroup", { name: "Module shape" })).toBeVisible();
    expect(await overflow(page)).toEqual([]);
  });
});
