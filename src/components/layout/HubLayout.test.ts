import svelteRenderer from "@astrojs/svelte/server.js";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import {
  demoHubData,
  demoHubSummaries,
  demoRegistry,
  demoSite,
} from "../../pages/dev/_tool-layout-demo";
import { createRegistry, getHub, type Registry } from "../../tools/registry";
import HubLayout from "./HubLayout.astro";

async function render(props: Record<string, unknown> = {}): Promise<string> {
  // HubLayout builds its JSON-LD from `site`.
  const container = await AstroContainer.create({
    astroConfig: { site: "https://tools.avelqor.com" },
  });
  container.addServerRenderer({ renderer: svelteRenderer, name: "@astrojs/svelte" });
  const registry = (props["registry"] as Registry | undefined) ?? demoRegistry;
  return container.renderToString(HubLayout, {
    props: {
      hub: getHub("finance"),
      data: demoHubData,
      summaries: demoHubSummaries,
      registry: demoRegistry,
      locale: "en",
      // An explicit site context from the same registry: component tests never read the
      // generated content store.
      site: demoSite("en", registry),
      ...props,
    },
    slots: { default: "<p>The demo intro.</p>" },
  });
}

type Node = { "@type": string; itemListElement?: { name: string; item: string }[] };

function graphOf(html: string): Node[] {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)];
  expect(blocks).toHaveLength(1);
  return (JSON.parse(blocks[0]?.[1] ?? "") as { "@graph": Node[] })["@graph"];
}

describe("HubLayout", () => {
  it("renders the trail, the h1, the intro and the tool list in that order", async () => {
    const html = await render();
    const at = (text: string) => html.indexOf(text);
    expect(html.match(/<h1\b[^>]*>Demo finance calculators<\/h1>/)).not.toBeNull();
    expect(at('aria-label="Breadcrumb"')).toBeGreaterThan(-1);
    expect(at('aria-label="Breadcrumb"')).toBeLessThan(at("<h1"));
    expect(at("<h1")).toBeLessThan(at("The demo intro."));
    expect(at("The demo intro.")).toBeLessThan(at('id="hub-tools-title"'));
  });

  it("lists every live tool of the hub with its subtitle, and no other", async () => {
    const html = await render();
    const start = html.indexOf('id="hub-tools-title"');
    const list = html.slice(start, html.indexOf("</section>", start));
    const links = [...list.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    expect(links).toEqual(["/demo-budget/", "/demo-goal/", "/demo-loan/", "/demo-tool/"]);
    expect(list).toContain("Splits a monthly income into budgets.");
    expect(list).not.toContain("demo-later");
  });

  it("describes the page with the site, the organization, the person and the visible trail only", async () => {
    const html = await render();
    const graph = graphOf(html);
    expect(graph.map((node) => node["@type"])).toEqual([
      "WebSite",
      "Organization",
      "Person",
      "BreadcrumbList",
    ]);
    const crumbs = graph
      .find((node) => node["@type"] === "BreadcrumbList")
      ?.itemListElement?.map(({ name, item }) => [name, item]);
    expect(crumbs).toEqual([
      ["Home", "https://tools.avelqor.com/"],
      ["Finance", "https://tools.avelqor.com/finance/"],
    ]);
    const trail = html.slice(html.indexOf('aria-label="Breadcrumb"'), html.indexOf("<h1"));
    // Ancestors are links; the current page is plain text with aria-current, and the
    // JSON-LD keeps its own URL.
    const links = [...trail.matchAll(/<a href="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/g)];
    const current = /<span aria-current="page"[^>]*>\s*([^<]+?)\s*<\/span>/.exec(trail);
    expect([
      ...links.map((m) => [m[2], `https://tools.avelqor.com${m[1]}`]),
      [current?.[1], "https://tools.avelqor.com/finance/"],
    ]).toEqual(crumbs);
    expect(html).not.toMatch(/CollectionPage|ItemList"/);
  });

  it("fails for a hub without a live tool", async () => {
    await expect(render({ registry: createRegistry({}) })).rejects.toThrow(
      'Hub "finance" has no live tool in en',
    );
  });
});
