import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import { addStyles } from "./helpers/styles";

// The finance islands hydrate in parts (src/components/core/Deferred.svelte,
// deferred-queue.ts), one task each after the island's root. Every part must keep its server
// elements (hydrated, not rendered again), and once the island is no longer [ssr] every part must
// respond. The step after the parts (browser locale, today's date) may still re-render rows inside.

const FINANCE = [
  "/compound-interest-calculator/",
  "/loan-calculator/",
  "/mortgage-calculator/",
  "/personal-loan-calculator/",
  "/car-loan-calculator/",
  "/investment-calculator/",
  "/dividend-calculator/",
  "/retirement-calculator/",
  "/savings-goal-calculator/",
  "/inflation-calculator/",
  "/uk-take-home-pay-calculator/",
  "/au-take-home-pay-calculator/",
  "/roi-calculator/",
  // The Business hub's calculators use the same deferred parts (VAT included).
  "/profit-margin-calculator/",
  "/markup-calculator/",
  "/break-even-calculator/",
  "/vat-calculator/",
];

for (const path of FINANCE) {
  test(`${path}: the parts hydrate in place and respond once the island is hydrated`, async ({
    page,
  }) => {
    const problems: string[] = [];
    // Svelte's hydration messages and page errors (WebKit also logs a CSP stylesheet refusal on
    // the finance pages, the same on main; it is not about hydration).
    page.on("console", (message) => {
      if (/svelte|hydrat/i.test(message.text())) problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const win = window as unknown as { serverNodes: Element[] };
        // Each part's wrapper and its top-level elements.
        win.serverNodes = [
          ...document.querySelectorAll("astro-island .deferred, astro-island .deferred > *"),
        ];
      });
    });
    await page.goto(path);
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));

    const kept = await page.evaluate(() => {
      const { serverNodes } = window as unknown as { serverNodes: Element[] };
      return {
        parts: document.querySelectorAll("astro-island .deferred").length,
        server: serverNodes.length,
        replaced: serverNodes.filter((node) => !node.isConnected).length,
        display: [...document.querySelectorAll(".deferred")].map(
          (el) => getComputedStyle(el).display,
        ),
      };
    });
    expect(kept.parts).toBeGreaterThanOrEqual(5);
    expect(kept.server).toBeGreaterThan(kept.parts);
    expect(kept.replaced, "server nodes replaced instead of hydrated").toBe(0);
    expect(new Set(kept.display)).toEqual(new Set(["contents"]));

    // A field, the results, the schedule's downloads and the actions, right away.
    const island = page.locator("astro-island:has(.calculator)");
    const primary = island.locator(".primary .figures").first();
    const before = await primary.textContent();
    const amount = island.locator("input[type='number']").first();
    const initial = await amount.inputValue();
    // 10 % more stays valid on every first field (an amount, an age, a number of years).
    await amount.fill(String(Math.round(Number(initial) * 1.1)));
    await expect(primary).not.toHaveText(before ?? "");

    const download = island.getByRole("button", { name: /^Download/ }).first();
    if ((await download.count()) > 0) {
      await download.click();
      await expect(island.locator("[data-announcer]")).toContainText(/download/i);
    }

    await island.getByRole("button", { name: "Reset" }).click();
    await expect(amount).toHaveValue(initial);
    await expect(primary).toHaveText(before ?? "");
    expect(problems).toEqual([]);
  });
}

test("the sections below the tool print in full (content-visibility)", async ({ page }) => {
  await page.goto("/compound-interest-calculator/");
  const visibility = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[data-section]")]
        .filter((el) =>
          ["how-it-works", "worked-example", "faq", "related"].includes(
            el.getAttribute("data-section") ?? "",
          ),
        )
        .map((el) => getComputedStyle(el).contentVisibility),
    );
  expect(new Set(await visibility())).toEqual(new Set(["auto"]));
  await page.emulateMedia({ media: "print" });
  expect(new Set(await visibility())).toEqual(new Set(["visible"]));
});

// What the user does before a part hydrates survives it, on one compound-interest page and
// one loan page. The island's scripts are held back until the user has acted, so every part is
// still server markup when the input happens.
const ADOPT = ["/compound-interest-calculator/", "/loan-calculator/"] as const;

/** Holds every script of the site until `release` is called. */
async function holdScripts(page: Page): Promise<() => void> {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/_astro\/.+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

const calculator = (page: Page) => page.locator("astro-island:has(.calculator)");
const hydrated = (page: Page) =>
  page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));

for (const path of ADOPT) {
  test.describe(`${path}: input before hydration`, () => {
    test("text typed before its part hydrates survives, and the result uses it", async ({
      page,
    }) => {
      // The result for the typed value, typed after hydration.
      await page.goto(path);
      await hydrated(page);
      const island = calculator(page);
      const amount = island.locator("input[type='number']").first();
      const initial = await amount.inputValue();
      const typed = String(Math.round(Number(initial) * 1.1));
      const primary = island.locator(".primary .figures").first();
      const before = await primary.textContent();
      await amount.fill(typed);
      await expect(primary).not.toHaveText(before ?? "");
      const expected = await primary.textContent();

      const release = await holdScripts(page);
      // Held module scripts hold the load event too.
      await page.goto(path, { waitUntil: "commit" });
      await expect(page.locator("astro-island[ssr]").first()).toBeAttached();
      await amount.fill(typed);
      release();
      await hydrated(page);
      await expect(amount).toHaveValue(typed);
      await expect(primary).toHaveText(expected ?? "");
    });

    test("a select changed before its part hydrates keeps the choice", async ({ page }) => {
      // Compound interest: the currency; the loan's currency select lists one currency until it is
      // used, so its payment frequency instead.
      const [label, value] =
        path === "/compound-interest-calculator/"
          ? ["Currency", "EUR"]
          : ["Payment frequency", "weekly"];
      await page.goto(path);
      await hydrated(page);
      const island = calculator(page);
      const primary = island.locator(".primary .figures").first();
      const before = await primary.textContent();

      const release = await holdScripts(page);
      await page.goto(path, { waitUntil: "commit" });
      const select = island.getByLabel(label, { exact: true });
      await select.selectOption(value);
      release();
      await hydrated(page);
      await expect(select).toHaveValue(value);
      await expect(primary).not.toHaveText(before ?? "");
      if (value === "EUR") await expect(primary).toContainText("€");
    });

    test("one click runs a control's action once", async ({ page }) => {
      await page.addInitScript(() => {
        const win = window as unknown as { copies: string[] };
        win.copies = [];
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text: string) => {
              win.copies.push(text);
            },
          },
        });
      });
      await page.goto(path);
      await hydrated(page);
      await calculator(page).getByRole("button", { name: "Copy link" }).click();
      await expect(calculator(page).getByText("Link copied")).toBeVisible();
      await page.waitForTimeout(200);
      expect(
        await page.evaluate(() => (window as unknown as { copies: string[] }).copies),
      ).toHaveLength(1);
    });
  });

  test.describe(`${path}: [ssr] until the last step`, () => {
    test.use({ locale: "de-DE" });

    test("is set again on astro:hydrate and removed after the last queued step", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const win = window as unknown as { log: string[] };
        win.log = [];
        const figure = () =>
          document.querySelector("astro-island .calculator .primary .figures")?.textContent ?? "";
        const isCalculator = (node: EventTarget | null) =>
          node instanceof Element &&
          node.matches("astro-island") &&
          node.querySelector(".calculator");
        document.addEventListener(
          "astro:hydrate",
          (event) => {
            if (!isCalculator(event.target)) return;
            const island = event.target as Element;
            // After Astro's dispatch, once every listener has run.
            queueMicrotask(() => win.log.push(`hydrate ssr=${island.hasAttribute("ssr")}`));
          },
          true,
        );
        new MutationObserver((records) => {
          for (const record of records) {
            if (!isCalculator(record.target)) continue;
            // oldValue null: the attribute was absent, so this mutation set it.
            win.log.push(`${record.oldValue === null ? "set" : "removed"} ${figure()}`);
          }
        }).observe(document, {
          subtree: true,
          attributes: true,
          attributeFilter: ["ssr"],
          attributeOldValue: true,
        });
      });
      await page.goto(path);
      await hydrated(page);
      await page.waitForTimeout(200);
      const log = await page.evaluate(() => (window as unknown as { log: string[] }).log);
      // Astro removes [ssr] after the island's root, the queue sets it again on astro:hydrate and
      // removes it once the last step ran: by then the browser locale (de-DE) formats the figures.
      expect(log.map((entry) => entry.split(" ")[0])).toEqual([
        "removed",
        "set",
        "hydrate",
        "removed",
      ]);
      // A decimal comma ("386,66 €", "31.998,32 €"); the server's en-US figures have a point.
      const decimalComma = /\d,\d{2}(?!\d)/;
      expect(log.at(-1)).toMatch(decimalComma);
      expect(log[0]).not.toMatch(decimalComma);
    });
  });
}

// The sections under the tool skip rendering until they near the viewport
// (content-visibility, ToolLayout.astro). Their paint containment must not clip focus rings, and
// the padding that makes room for them must leave every box where it was without them.
const SKIPPED = ["how-it-works", "worked-example", "faq", "related"] as const;

/** Every element in the sections under the tool, each section rendered first: "name:box". */
const sectionBoxes = (page: Page) =>
  page.evaluate(async (names) => {
    const out: string[] = [];
    for (const name of [...names, "byline"]) {
      const section = document.querySelector(`[data-section="${name}"]`);
      if (!section) continue;
      section.scrollIntoView();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (const node of section.querySelectorAll("*")) {
        const box = node.getBoundingClientRect();
        const values = [box.left, box.top + window.scrollY, box.width, box.height];
        out.push(`${name}:${node.tagName}:${values.map(Math.round).join(",")}`);
      }
    }
    return out;
  }, SKIPPED);

for (const path of ["/compound-interest-calculator/", "/exif-remover/"]) {
  for (const width of [390, 1280]) {
    test(`${path} at ${width}px: the sections under the tool keep their pre-containment layout`, async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const now = await sectionBoxes(page);
      const sections = SKIPPED.map((name) => `[data-section="${name}"]`).join(",");
      // The layout without containment or ring room.
      await addStyles(
        page,
        `${sections} { content-visibility: visible !important; padding: 0 !important; margin-inline: 0 !important; margin-block-end: 0 !important; }
          .section + .section:is(${sections}) { margin-block-start: var(--space-12) !important; }
          .prose[data-section="how-it-works"] { max-inline-size: 48rem !important; }`,
      );
      const before = await sectionBoxes(page);
      expect(now.length).toBe(before.length);
      // Firefox may round a box a pixel apart; other engines match exactly.
      const tolerance = browserName === "firefox" ? 1 : 0;
      const moved = now.filter((entry, index) => {
        const a = entry.split(":")[2]?.split(",").map(Number) ?? [];
        const b = before[index]?.split(":")[2]?.split(",").map(Number) ?? [];
        return a.some((value, i) => Math.abs(value - (b[i] ?? Number.NaN)) > tolerance);
      });
      expect(moved).toEqual([]);
    });
  }
}

test("focus rings fit inside the sections under the tool", async ({ page }) => {
  await page.goto("/compound-interest-calculator/");
  const clipped = await page.evaluate(async (names) => {
    const out: string[] = [];
    // The ring of :focus-visible (base.css), from its tokens.
    const root = getComputedStyle(document.documentElement);
    const ring =
      Number.parseFloat(root.getPropertyValue("--focus-ring-width")) +
      Number.parseFloat(root.getPropertyValue("--focus-ring-offset"));
    if (!(ring > 0)) throw new Error("no focus ring tokens");
    for (const name of names) {
      const section = document.querySelector(`[data-section="${name}"]`);
      if (!section) continue;
      section.scrollIntoView();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const clip = section.getBoundingClientRect();
      for (const node of section.querySelectorAll<HTMLElement>("a[href], summary, button")) {
        const box = node.getBoundingClientRect();
        if (
          box.left - ring < clip.left - 0.5 ||
          box.right + ring > clip.right + 0.5 ||
          box.top - ring < clip.top - 0.5 ||
          box.bottom + ring > clip.bottom + 0.5
        ) {
          out.push(`${name}: ${node.tagName} ${node.textContent?.trim().slice(0, 30)}`);
        }
      }
    }
    return out;
  }, SKIPPED);
  expect(clipped).toEqual([]);
});
