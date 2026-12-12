import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import svelteRenderer from "@astrojs/svelte/server.js";
import type { SSRManifest } from "astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { toolPageIds } from "../../scripts/tool-pages";
import type { ToolSummaries } from "../components/layout/tool-links";
import { type Locale, localeHomes, localeStrings } from "../i18n";
import { createSiteContext } from "../lib/site";
import { demoData } from "../pages/dev/_tool-layout-demo";
import { currencyLocaleProps, LOCALIZED_ISLANDS, localeProps } from "./island-props";
import { registry } from "./registry";
import type { ToolMeta } from "./types";

const TOOLS = dirname(fileURLToPath(import.meta.url));
const pages = import.meta.glob<{ default: Parameters<AstroContainer["renderToString"]>[0] }>(
  "./*/Page.astro",
);
const source = (id: string) => readFileSync(join(TOOLS, id, "Page.astro"), "utf8");

/**
 * A live tool's page, rendered with the demo copy and a site context: the opening tags of its
 * islands from src/tools/ (the page's own next-step link is an island too).
 */
async function renderIsland(tool: ToolMeta): Promise<string> {
  // The container knows Astro's own directives only; `client:warm` is added by astro.config.mjs.
  const container = await AstroContainer.create({
    astroConfig: { site: "https://tools.avelqor.com" },
    manifest: {
      clientDirectives: new Map([
        ["load", "(self.Astro||(self.Astro={})).load=async()=>{}"],
        ["warm", "(self.Astro||(self.Astro={})).warm=async()=>{}"],
        ["idle", "(self.Astro||(self.Astro={})).idle=async()=>{}"],
      ]),
    } as Partial<SSRManifest> as SSRManifest,
  });
  container.addServerRenderer({ renderer: svelteRenderer, name: "@astrojs/svelte" });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
  const load = pages[`./${tool.id}/Page.astro`];
  if (!load) throw new Error(`No page for "${tool.id}"`);
  const summaries: ToolSummaries = new Map(
    registry.liveTools.map(({ id }) => [id, { h1: id, subtitle: id }]),
  );
  // An explicit site context: component tests never read the generated content store.
  const site = createSiteContext({
    locale: "en",
    registry,
    texts: new Map(
      registry.liveTools.map(({ id }) => [id, { h1: id, subtitle: id, primaryKeyword: id }]),
    ),
    pages: new Map([["licenses", new Set<Locale>(["en"])]]),
    blog: false,
    homes: localeHomes,
  });
  const html = await container.renderToString((await load()).default, {
    props: {
      tool,
      data: demoData,
      body: "",
      summaries,
      locale: "en",
      site,
    },
  });
  return [...html.matchAll(/<astro-island\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => /component-url="[^"]*\/src\/tools\//.test(tag))
    .join("\n");
}

describe("tool pages", () => {
  // A tool can't go live without its page, and a non-live tool's page would bundle its island and
  // Worker even with no path built, so only live tools have one.
  it("has a page for every live tool and none for a tool that isn't live", () => {
    const live = registry.liveTools.map((tool) => tool.id).toSorted();
    expect(toolPageIds(TOOLS)).toEqual(live);
  });

  it("builds each page's own tool's paths", () => {
    for (const id of toolPageIds(TOOLS))
      expect(source(id), id).toContain(`getStaticPaths = () => toolPaths("${id}")`);
  });

  // The finance and business calculators hydrate with `client:warm` (`client:load` after the cold
  // start of Intl); every other island with `client:load`.
  it("renders each live tool's own island, hydrated on load", async () => {
    for (const tool of registry.liveTools) {
      const islands = await renderIsland(tool);
      expect(islands.match(/<astro-island\b/g), tool.id).toHaveLength(1);
      expect(islands, tool.id).toMatch(new RegExp(`component-url="[^"]*/src/tools/${tool.id}/`));
      const client = ["finance", "business"].includes(tool.category) ? "warm" : "load";
      expect(islands, tool.id).toContain(`client="${client}"`);
      // An English page passes no locale or strings, so its HTML is as before.
      expect(islands, tool.id).not.toMatch(/props="[^"]*(?:locale|strings)/);
    }
  }, 60_000);

  // Each localized island gets the page locale and its strings, plus the currency's locale.
  it("passes the locale props on the pages of the localized islands only", () => {
    for (const id of toolPageIds(TOOLS)) {
      const passes = /\{\.\.\.(?:currencyLocaleProps|localeProps)\(tool, locale\)\}/.test(
        source(id),
      );
      expect(passes, id).toBe(LOCALIZED_ISLANDS.has(id));
    }
  });
});

describe("island locale props", () => {
  const tool = (id: string) => registry.getTool(id) as ToolMeta;

  it("passes nothing on an English page", () => {
    for (const id of LOCALIZED_ISLANDS) {
      expect(localeProps(tool(id), "en"), id).toEqual({});
      expect(currencyLocaleProps(tool(id), "en"), id).toEqual({});
    }
  });

  it("passes the page locale and the tool's strings to a localized island in Arabic", () => {
    for (const id of LOCALIZED_ISLANDS) {
      const { locale, strings, ...rest } = currencyLocaleProps(tool(id), "ar");
      expect(locale, id).toBe("ar");
      // The reviewed strings of the tool's scope: the loan calculator's 58.
      const keys = Object.keys(localeStrings("ar", tool(id).strings));
      expect(Object.keys(strings ?? {}).toSorted(), id).toEqual(keys.toSorted());
      if (id === "loan-calculator") expect(keys).toHaveLength(58);
      // The Business islands get every key of their dictionary.
      const count = (pattern: RegExp) => keys.filter((key) => pattern.test(key)).length;
      if (id === "break-even-calculator") expect(count(/^be\./)).toBe(24);
      if (id === "markup-calculator") expect(count(/^(pr|pm|mu)\./)).toBe(33);
      // The ROI and compound interest islands get every key of theirs.
      if (id === "roi-calculator") expect(count(/^ri\./)).toBe(21);
      if (id === "compound-interest") expect(count(/^ci\./)).toBe(63);
      // Every Arabic island opens in SAR before the browser's region is known.
      expect(rest, id).toEqual({ currencyLocale: "ar-SA" });
    }
  });

  it("refuses an Arabic page for a tool whose island takes no locale", () => {
    expect(() => localeProps(tool("mortgage-calculator"), "ar")).toThrow(
      /"mortgage-calculator" island takes no page locale yet/,
    );
  });
});
