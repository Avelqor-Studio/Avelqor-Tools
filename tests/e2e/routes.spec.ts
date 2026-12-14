/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORY_IDS } from "../../src/tools/types";
import { expect, test } from "./fixtures";

// The tool and hub routes of src/pages/[slug].astro as built: a hub page exists only
// for a hub with a live tool, and it links every tool page whose trail names it. Checked on dist/
// without the registry, so it holds for whatever is live.

interface Built {
  /** Hub path → the tool paths its list links. */
  readonly hubs: ReadonlyMap<string, readonly string[]>;
  /** Tool path → the hub path its trail names. */
  readonly tools: ReadonlyMap<string, string>;
}

const links = (html: string): string[] =>
  [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1] ?? "");

function built(): Built {
  // `pnpm test:e2e` builds dist/ before Playwright starts.
  expect(existsSync("dist/index.html")).toBe(true);
  const hubs = new Map<string, string[]>();
  const tools = new Map<string, string>();
  for (const entry of readdirSync("dist", { withFileTypes: true })) {
    const file = join("dist", entry.name, "index.html");
    if (!entry.isDirectory() || !existsSync(file)) continue;
    const html = readFileSync(file, "utf8");
    const path = `/${entry.name}/`;
    if (html.includes('data-section="tool"')) {
      const trail = html.match(/aria-label="Breadcrumb"(.*?)<\/nav>/s)?.[1] ?? "";
      tools.set(path, links(trail)[1] ?? "");
    } else if ((CATEGORY_IDS as readonly string[]).includes(entry.name)) {
      const list = html.match(/id="hub-tools-title"(.*?)<\/section>/s)?.[1] ?? "";
      hubs.set(path, links(list));
    }
  }
  return { hubs, tools };
}

/** Every built HTML page under dist/, as `/<path>/`. */
function pages(dir = "dist", prefix = "/"): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile() && entry.name === "index.html") return [prefix];
    if (!entry.isDirectory() || entry.name.startsWith("_")) return [];
    return pages(join(dir, entry.name), `${prefix}${entry.name}/`);
  });
}

// An Arabic page is built only from reviewed Arabic content: the home, the finance hub
// and the loan calculator, the business hub and its four tools. No Arabic tools
// directory or blog yet.
test("builds the Arabic pages with reviewed content, and only those", () => {
  built();
  expect(
    pages()
      .filter((path) => path.startsWith("/ar/"))
      .toSorted(),
  ).toEqual([
    "/ar/",
    "/ar/break-even-calculator/",
    "/ar/business/",
    "/ar/compound-interest-calculator/",
    "/ar/finance/",
    "/ar/loan-calculator/",
    "/ar/markup-calculator/",
    "/ar/profit-margin-calculator/",
    "/ar/roi-calculator/",
    "/ar/vat-calculator/",
  ]);
});

// Every page carries its locale's lang and dir in the server HTML.
test("sets lang and dir in the HTML of every built page", () => {
  built();
  for (const path of pages()) {
    const html = readFileSync(join("dist", path, "index.html"), "utf8");
    const expected = path.startsWith("/ar/")
      ? '<html lang="ar" dir="rtl"'
      : '<html lang="en" dir="ltr"';
    expect(html, path).toContain(expected);
  }
});

test("builds a hub page only for a hub that has a tool page", () => {
  const { hubs, tools } = built();
  expect([...hubs.keys()].sort()).toEqual([...new Set(tools.values())].sort());
  for (const [hub, listed] of hubs) expect(listed.length, hub).toBeGreaterThan(0);
});

test("each hub links every tool page in it, and only those", () => {
  const { hubs, tools } = built();
  for (const [hub, listed] of hubs) {
    const inHub = [...tools].filter(([, toolHub]) => toolHub === hub).map(([tool]) => tool);
    expect([...listed].sort(), hub).toEqual(inHub.sort());
  }
});

// Until the 404 page exists, Pages answers an unknown path with the home page.
test("serves no hub page for a hub without a tool page", async ({ request }) => {
  const { hubs } = built();
  for (const id of CATEGORY_IDS) {
    if (hubs.has(`/${id}/`)) continue;
    const response = await request.get(`/${id}/`);
    expect(await response.text(), id).not.toContain('id="hub-tools-title"');
  }
});
