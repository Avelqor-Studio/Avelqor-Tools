import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import svelteRenderer from "@astrojs/svelte/server.js";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { ADS_ENABLED } from "../../config/ads";
import { demoData, demoSite, demoTool } from "../../pages/dev/_tool-layout-demo";
import AdSlot from "./AdSlot.astro";
import ToolLayout from "./ToolLayout.astro";

async function render(props: Record<string, unknown> = {}): Promise<string> {
  const container = await AstroContainer.create();
  return (await container.renderToString(AdSlot, { props })).trim();
}

async function page(ad: string): Promise<string> {
  // ToolLayout builds its JSON-LD from `site`.
  const container = await AstroContainer.create({
    astroConfig: { site: "https://tools.avelqor.com" },
  });
  // The header renders Svelte components (icons, tiles) as static HTML.
  container.addServerRenderer({ renderer: svelteRenderer, name: "@astrojs/svelte" });
  // An explicit site context: component tests never read the generated content store.
  return container.renderToString(ToolLayout, {
    props: { tool: demoTool, data: demoData, locale: "en", site: demoSite() },
    slots: { default: "<p>Tool</p>", ad },
  });
}

/** Source files under src/, tests excluded, with `/` separators. */
function sources(): string[] {
  return readdirSync("src", { recursive: true, encoding: "utf8" })
    .map((file) => join("src", file).replaceAll("\\", "/"))
    .filter((file) => /\.(astro|svelte|ts|js|mjs|html|md)$/.test(file))
    .filter((file) => !file.endsWith(".test.ts"));
}

describe("AdSlot", () => {
  it("is off by default (ADS_ENABLED unset)", async () => {
    expect(ADS_ENABLED).toBe(false);
    expect(await render()).toBe("");
  });

  it("renders nothing when disabled", async () => {
    expect(await render({ enabled: false })).toBe("");
  });

  it("renders one labeled, empty box with no ad code when enabled", async () => {
    const html = await render({ enabled: true });
    expect(html.match(/class="ad-slot\b/g)).toHaveLength(1);
    expect(html.match(/class="ad-box\b/g)).toHaveLength(1);
    expect(html).toMatch(/<p class="ad-label[^"]*"[^>]*>Advertisement<\/p>/);
    expect(html).not.toMatch(/<(script|iframe|ins)\b|adsbygoogle/i);
  });

  it("leaves no ad wrapper in ToolLayout when off, one when on", async () => {
    const off = await page(await render());
    expect(off).not.toContain('data-section="ad"');
    expect(off).not.toContain("ad-slot");
    const on = await page(await render({ enabled: true }));
    expect(on.match(/data-section="ad"/g)).toHaveLength(1);
    expect(on.match(/class="ad-slot\b/g)).toHaveLength(1);
  });

  // Real pages follow ADS_ENABLED; only the dev fixtures force the slot on.
  it("is forced on with `enabled` only in src/pages/dev/", () => {
    const forcing = sources().filter((file) =>
      /<AdSlot\b[^>]*\benabled\b/.test(readFileSync(file, "utf8")),
    );
    // The fixture keeps the pattern honest: it must match where `enabled` is passed.
    expect(forcing).toContain("src/pages/dev/_tool-layout.astro");
    expect(forcing.filter((file) => !file.startsWith("src/pages/dev/"))).toEqual([]);
  });

  it("ships no ad code anywhere in src/ yet", () => {
    const withAdCode = sources().filter((file) =>
      /adsbygoogle|googlesyndication|doubleclick/i.test(readFileSync(file, "utf8")),
    );
    expect(withAdCode).toEqual([]);
  });
});
