import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { type JsonLdGraph, serializeJsonLd } from "../../lib/schema";
import JsonLd from "./JsonLd.astro";

const graph: JsonLdGraph = {
  "@context": "https://schema.org",
  "@graph": [{ "@type": "Thing", name: "</script><!-- Suliaman İbrahim & co -->" }],
};

describe("JsonLd", () => {
  it("writes one data block holding the escaped graph", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(JsonLd, { props: { graph } });
    expect(html.match(/<script\b/g)).toHaveLength(1);
    const match = html.match(/^<script type="application\/ld\+json">(.*)<\/script>$/s);
    expect(match?.[1]).toBe(serializeJsonLd(graph));
    expect(JSON.parse(match?.[1] ?? "")).toEqual(graph);
  });

  // set:html with a raw string is the one way to write unescaped markup, so JSON-LD goes through
  // this component only.
  it("is the only source file that writes a JSON-LD block", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((file) => join("src", file).replaceAll("\\", "/"))
      .filter((file) => /\.(astro|svelte|ts|js|mjs|html|md)$/.test(file))
      .filter((file) => !file.endsWith(".test.ts"));
    const writers = files.filter((file) => readFileSync(file, "utf8").includes("ld+json"));
    expect(writers).toEqual(["src/components/layout/JsonLd.astro"]);
    const source = readFileSync("src/components/layout/JsonLd.astro", "utf8");
    expect(source.match(/set:html/g)).toHaveLength(1);
    expect(source).toContain("set:html={json}");
    expect(source).toContain("const json = serializeJsonLd(");
  });
});
