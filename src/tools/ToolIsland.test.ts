import svelteRenderer from "@astrojs/svelte/server.js";
import type { SSRManifest } from "astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { localeStrings } from "../i18n";
import { demoTool } from "../pages/dev/_tool-layout-tools";
import { registry } from "./registry";
import ToolIsland from "./ToolIsland.astro";
import type { ToolMeta } from "./types";

async function render(tool: ToolMeta, locale?: "en" | "ar"): Promise<string> {
  // The container knows Astro's own directives only; `client:warm` is added by astro.config.mjs.
  const container = await AstroContainer.create({
    manifest: {
      clientDirectives: new Map([
        ["load", "(self.Astro||(self.Astro={})).load=async()=>{}"],
        ["warm", "(self.Astro||(self.Astro={})).warm=async()=>{}"],
      ]),
    } as Partial<SSRManifest> as SSRManifest,
  });
  container.addServerRenderer({ renderer: svelteRenderer, name: "@astrojs/svelte" });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
  const props = locale ? { tool, locale } : { tool };
  return (await container.renderToString(ToolIsland, { props })).trim();
}

describe("ToolIsland", () => {
  // A tool can't go live without its island line. The finance and business calculators hydrate
  // with `client:warm` (`client:load` after the cold start of Intl); every other
  // island with `client:load`.
  it("renders each live tool's own island, hydrated on load", async () => {
    for (const tool of registry.liveTools) {
      const html = await render(tool);
      expect(html.match(/<astro-island\b/g), tool.id).toHaveLength(1);
      expect(html, tool.id).toMatch(new RegExp(`component-url="[^"]*/src/tools/${tool.id}/`));
      const client = ["finance", "business"].includes(tool.category) ? "warm" : "load";
      expect(html, tool.id).toContain(`client="${client}"`);
    }
  });

  // A non-live tool's island would be bundled even unrendered, so it has no line.
  it("renders nothing for a registered tool that isn't live", async () => {
    const offline = registry.tools.filter((tool) => !registry.isLive(tool.id));
    for (const tool of offline) expect(await render(tool), tool.id).toBe("");
  });

  // An island on a page in another locale gets the locale and its strings.
  it("passes no locale or strings on an English page, so its HTML is unchanged", async () => {
    for (const id of [
      "compound-interest",
      "loan-calculator",
      "profit-margin-calculator",
      "roi-calculator",
    ]) {
      const tool = registry.getTool(id) as ToolMeta;
      const html = await render(tool, "en");
      expect(html, id).toBe(await render(tool));
      expect(html, id).not.toMatch(/props="[^"]*(?:locale|strings)/);
    }
  });

  it("passes the page locale and the tool's strings to a pilot island in Arabic", async () => {
    const islands = [
      "compound-interest",
      "loan-calculator",
      "profit-margin-calculator",
      "markup-calculator",
      "break-even-calculator",
      "roi-calculator",
    ];
    for (const id of islands) {
      const tool = registry.getTool(id) as ToolMeta;
      const html = await render(tool, "ar");
      const raw = /props="([^"]*)"/.exec(html)?.[1]?.replaceAll("&quot;", '"') ?? "";
      const { locale, strings, ...rest } = JSON.parse(raw);
      expect(locale, id).toEqual([0, "ar"]);
      // The reviewed strings of the tool's scope: the loan calculator's 58.
      const keys = Object.keys(localeStrings("ar", tool.strings));
      expect(Object.keys(strings[1]).toSorted(), id).toEqual(keys.toSorted());
      if (id === "loan-calculator") expect(keys).toHaveLength(58);
      // The Business islands get every key of their dictionary.
      const count = (pattern: RegExp) => keys.filter((key) => pattern.test(key)).length;
      if (id === "break-even-calculator") expect(count(/^be\./)).toBe(24);
      if (id === "markup-calculator") expect(count(/^(pr|pm|mu)\./)).toBe(33);
      // The ROI and compound interest islands get every key of theirs.
      if (id === "roi-calculator") expect(count(/^ri\./)).toBe(21);
      if (id === "compound-interest") expect(count(/^ci\./)).toBe(63);
      // Every Arabic island opens in SAR before the browser's region is known: the loan,
      // pricing and break-even, ROI and compound interest calculators.
      expect(rest, id).toEqual({ currencyLocale: [0, "ar-SA"] });
    }
  });

  it("refuses an Arabic page for a tool whose island takes no locale", async () => {
    await expect(render(registry.getTool("mortgage-calculator") as ToolMeta, "ar")).rejects.toThrow(
      /"mortgage-calculator" island takes no page locale yet/,
    );
  });

  it("renders nothing for a tool it doesn't know", async () => {
    expect(await render(demoTool)).toBe("");
  });
});
