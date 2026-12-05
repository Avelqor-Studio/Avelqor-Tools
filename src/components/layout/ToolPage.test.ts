import svelteRenderer from "@astrojs/svelte/server.js";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import {
  demoData,
  demoRegistry,
  demoSite,
  demoSummaries,
  demoTool,
} from "../../pages/dev/_tool-layout-demo";
import ToolPage from "./ToolPage.astro";
import { TOOL_SECTIONS } from "./tool-sections";

// The route's body: rendered Markdown filled by fillBodyHtml(), values already escaped.
const BODY = '<h2 id="how">How it works</h2><p>a &lt; b &amp; &quot;c&quot; doubles to 2,000.</p>';

async function render(tool = demoTool): Promise<string> {
  // ToolLayout builds its JSON-LD from `site`.
  const container = await AstroContainer.create({
    astroConfig: { site: "https://tools.avelqor.com" },
  });
  container.addServerRenderer({ renderer: svelteRenderer, name: "@astrojs/svelte" });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
  return container.renderToString(ToolPage, {
    props: {
      tool,
      data: demoData,
      body: BODY,
      summaries: demoSummaries,
      registry: demoRegistry,
      locale: "en",
      // An explicit site context: component tests never read the generated content store.
      site: demoSite(),
    },
    slots: { default: '<p id="island">Island</p>' },
  });
}

/** The inner HTML of a section wrapper: from its tag to the next section's. */
function section(html: string, name: string): string {
  const start = html.indexOf(`data-section="${name}"`);
  if (start < 0) return "";
  const next = html.indexOf('data-section="', start + 1);
  return html.slice(start, next < 0 ? undefined : next);
}

describe("ToolPage", () => {
  it("fills every section in order, with no ad wrapper while ADS_ENABLED is off", async () => {
    const html = await render();
    const order = [...html.matchAll(/data-section="([^"]+)"/g)].map((match) => match[1]);
    expect(order).toEqual(TOOL_SECTIONS.filter((name) => name !== "ad"));
    expect(html).not.toContain("ad-slot");
  });

  it("leaves out the privacy line for file tools, whose Dropzone holds it", async () => {
    const html = await render({ ...demoTool, privacy: "files" });
    expect(section(html, "privacy")).toBe("");
    expect(html).not.toContain("privacy-line");
    expect(section(await render(), "privacy")).toContain("Nothing you type is sent to us.");
  });

  it("puts the island in the tool section", async () => {
    expect(section(await render(), "tool")).toContain('<p id="island">Island</p>');
  });

  it("puts the filled body in how-it-works as it is, escaped values not escaped twice", async () => {
    const body = section(await render(), "how-it-works");
    expect(body).toContain(BODY);
    expect(body).not.toContain("&amp;lt;");
  });

  it("renders the worked example and FAQ from the filled data the JSON-LD uses", async () => {
    const html = await render();
    expect(section(html, "worked-example")).toContain("2,000");
    const answer = demoData.faq[0]?.a ?? "";
    expect(answer).toContain("2,000");
    expect(section(html, "faq")).toContain(answer);
    const json = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? "";
    const graph = JSON.parse(json) as { "@graph": { "@type": string; mainEntity?: unknown }[] };
    const faq = graph["@graph"].find((node) => node["@type"] === "FAQPage");
    expect(JSON.stringify(faq?.mainEntity)).toContain(JSON.stringify(answer));
  });

  it("links the live next step and related tools from the registry", async () => {
    const html = await render();
    expect(section(html, "next-step")).toContain('href="/demo-loan/"');
    const related = [...section(html, "related").matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    expect(related).toEqual(["/demo-loan/", "/demo-budget/", "/demo-goal/"]);
  });
});
