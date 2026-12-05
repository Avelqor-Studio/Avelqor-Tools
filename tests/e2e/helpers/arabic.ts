/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { expectNoAxeViolations } from "./axe";
import { expect } from "./fixtures";

// What every Arabic tool page shares in e2e (first the loan checks, shared with the Business
// pages): the reviewed strings, the Latin words the copy may keep, SAR in `ar` with Western digits,
// and the page-level checks (lang and dir, no leftover English, no sideways scroll, axe).

export const FSI = "⁨";
export const PDI = "⁩";

/** The reviewed Arabic string of a key, from the given `src/i18n/ui*.ar.json` files; throws if none. */
export function arabicStrings(...files: string[]): (key: string) => string {
  const strings: Record<string, string> = Object.assign(
    {},
    ...files.map((file) => JSON.parse(readFileSync(`src/i18n/${file}`, "utf8"))),
  );
  return (key) => {
    const value = strings[key];
    if (value === undefined) throw new Error(`No reviewed Arabic string "${key}"`);
    return value;
  };
}

/** The Latin words allowed in Arabic copy (docs/i18n/ar-allowlist.txt), and the author's name. */
const ALLOWED_LATIN = new Set([
  ...readFileSync("docs/i18n/ar-allowlist.txt", "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .flatMap((line) => line.split(/[ .]/)),
  "Suliaman",
  "İbrahim",
]);

/** An amount in SAR as an Arabic page writes it: `ar` with Western digits (glossary D1). */
export const sar = new Intl.NumberFormat("ar", {
  style: "currency",
  currency: "SAR",
  numberingSystem: "latn",
});

/** A percentage as an Arabic page writes it (up to 3 decimals, as the inputs take). */
export const arPercent = new Intl.NumberFormat("ar", {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
  numberingSystem: "latn",
});

/**
 * The page is Arabic and right to left, has its title and H1, no Latin word outside the allowlist
 * (apart from what is marked as another language: the language switcher, and code: the formulas),
 * no sideways scroll, and no axe violation.
 */
export async function expectArabicPage(page: Page, title: string, h1: string): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page).toHaveTitle(title);
  await expect(page.getByRole("heading", { level: 1, name: h1 })).toBeVisible();
  const latin = await page.evaluate(() => {
    const words: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('[lang]:not([lang="ar"]), script, style, template, code'))
        continue;
      const found = (node.textContent ?? "").match(
        /\p{Script=Latin}+(?:['’-]\p{Script=Latin}+)*/gu,
      );
      words.push(...(found ?? []));
    }
    return words;
  });
  expect(latin.filter((word) => !ALLOWED_LATIN.has(word))).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoAxeViolations(page);
}

const IN_ENGLISH = "(بالإنجليزية)";

/**
 * The tool cards of an Arabic page (the related list, or the next-step card) and where they link,
 * in order. A card to an Arabic page shows that page's name and subtitle, unmarked. A card
 * to an English-only page shows the tool's Arabic name (`toolName.<id>` in ui.server.ar.json)
 * followed by «(بالإنجليزية)», keeps `hreflang="en"`, and has no English subtitle and no element
 * marked as another language: no English text is left on it. The mark is painted to the left of
 * the name, where right-to-left reading puts it last.
 */
export async function expectToolCards(
  page: Page,
  section: "related" | "next-step",
  hrefs: readonly string[],
): Promise<void> {
  const ar = arabicStrings("ui.server.ar.json");
  const scope =
    section === "related"
      ? page.locator("section", { has: page.getByRole("heading", { name: ar("related.heading") }) })
      : page.locator("section.next-step");
  const links = scope.getByRole("link");
  await expect(links).toHaveCount(hrefs.length);
  expect(await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")))).toEqual(
    hrefs,
  );
  // The card: the related list item, or the whole next-step section.
  const card = (link: Locator) =>
    section === "related" ? link.locator("xpath=ancestor::li[1]") : scope;
  for (const [index, href] of hrefs.entries()) {
    const link = links.nth(index);
    if (href.startsWith("/ar/")) {
      await expect(link).not.toHaveAttribute("hreflang", /./);
      await expect(card(link)).not.toContainText(IN_ENGLISH);
      continue;
    }
    const name = ar(`toolName.${href.replaceAll("/", "")}`);
    await expect(card(link)).toHaveCount(1);
    // Off screen, WebKit lays out no glyph boxes (content-visibility); measure in view.
    await link.scrollIntoViewIfNeeded();
    await expect(link).toHaveAttribute("hreflang", "en");
    await expect(link).not.toHaveAttribute("lang", /./);
    await expect(card(link).locator("[lang], [dir]")).toHaveCount(0);
    const text = (await card(link).textContent()) ?? "";
    expect(text, href).not.toMatch(/\p{Script=Latin}/u);
    // The name, then the mark: inside the link on a related card, after it on the next-step card.
    expect((await link.textContent())?.replace(/\s+/g, " ").trim(), href).toBe(
      section === "related" ? `${name} ${IN_ENGLISH}` : name,
    );
    await expect(card(link).locator(".lang-mark")).toHaveText(IN_ENGLISH);
    // No subtitle: the related card's only line is the link; the next-step card keeps its note.
    await expect(
      card(link).locator(section === "related" ? "p" : "p:not(.target, .note)"),
    ).toHaveCount(0);
    const [nameBox, markBox] = await Promise.all([
      link.evaluate((element, wanted) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = (node.textContent ?? "").indexOf(wanted);
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + wanted.length);
          const { left, bottom } = range.getBoundingClientRect();
          return { left, bottom };
        }
        return null;
      }, name),
      card(link).locator(".lang-mark").boundingBox(),
    ]);
    if (!nameBox || !markBox) throw new Error(`${href}: name or mark not painted`);
    // On the name's last line the mark ends left of the name; wrapped, it starts on a lower line.
    const wrapped = markBox.y >= nameBox.bottom - 2;
    expect(
      wrapped || markBox.x + markBox.width <= nameBox.left + 1,
      `${href}: mark placement`,
    ).toBe(true);
  }
}

/**
 * The server HTML opens the island in SAR (ToolIsland's `currencyLocale`), before the
 * browser's region is known, whatever region the test browser has.
 */
export async function expectServerCurrencySar(
  request: APIRequestContext,
  path: string,
): Promise<void> {
  const html = await (await request.get(path)).text();
  expect(html).toMatch(/<option value="SAR" selected[^>]*>/);
  expect(html).not.toMatch(/<option value="(?!SAR")[A-Z]{3}" selected/);
}

/** Every hint of the island's fields, as the number of lines it takes. */
export async function hintLineCounts(page: Page): Promise<number[]> {
  return page.locator("p.hint").evaluateAll((hints) =>
    hints.map((hint) => {
      const lineHeight = Number.parseFloat(getComputedStyle(hint).lineHeight);
      // The text's own lines, not the 2lh minimum the break-even shell reserves (hintLines): one
      // client rect per line box fragment, so rects whose tops differ by under half a line share
      // a line (isolated runs split a line into several rects).
      const range = document.createRange();
      range.selectNodeContents(hint);
      const tops = [...range.getClientRects()].map((rect) => rect.top).toSorted((a, b) => a - b);
      return tops.filter(
        (top, index) => index === 0 || top - (tops[index - 1] ?? top) > lineHeight / 2,
      ).length;
    }),
  );
}

/** A field name that starts with `label` (required fields end with their mark), as a RegExp. */
export const labelStart = (label: string) =>
  new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);

/**
 * Asserts that `visible` (a negative figure such as "-20%" or "-100%") is painted left to right
 * inside `scope`, minus first: the left edges of its characters increase in logical order (the
 * glyph test from markup-calculator.spec.ts, shared). Format characters (LRM, LRI, FSI,
 * PDI) around and inside the figure are skipped, so the check reads the glyphs only. Left edges
 * only: WebKit's glyph boxes overlap by about 1 px.
 */
export async function expectPaintedLeftToRight(scope: Locator, visible: string): Promise<void> {
  const edges = await scope.evaluate((element, wanted) => {
    const format = /\p{Cf}/u;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      // Offsets of the non-format characters, so "‎-20‎%‎" reads as "-20%".
      const offsets = text.split("").flatMap((char, index) => (format.test(char) ? [] : [index]));
      const plain = offsets.map((index) => text[index]).join("");
      const at = plain.indexOf(wanted);
      if (at < 0) continue;
      return offsets.slice(at, at + wanted.length).map((offset) => {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        return { char: text[offset], left: range.getBoundingClientRect().left };
      });
    }
    return null;
  }, visible);
  expect(edges, `no text node holds ${visible}`).not.toBeNull();
  const lefts = (edges ?? []).map(({ left }) => left);
  expect(
    lefts.length === [...visible].length &&
      lefts.every((left, i) => i === 0 || left > (lefts[i - 1] ?? left)),
    `glyph edges of ${visible}: ${JSON.stringify(edges)}`,
  ).toBe(true);
}
