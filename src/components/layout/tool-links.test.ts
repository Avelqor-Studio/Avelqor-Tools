import { describe, expect, it } from "vitest";
import { createRegistry, type ToolModule } from "../../tools/registry";
import type { ToolMeta } from "../../tools/types";
import { hubLinks, nextStepLink, relatedLinks, type ToolSummaries } from "./tool-links";

function tool(id: string, overrides: Partial<ToolMeta> = {}): ToolMeta {
  return {
    id,
    category: "image",
    release: 1,
    slugs: { en: id },
    strings: [],
    related: [],
    nextStep: null,
    example: { compute: () => ({}) },
    stateKeys: {},
    sensitiveKeys: [],
    schema: { howTo: false },
    privacy: "inputs",
    icon: "wrench",
    needs: { worker: false, wasm: [] },
    ...overrides,
  };
}

const registryOf = (...tools: ToolMeta[]) =>
  createRegistry(
    Object.fromEntries(
      tools.map((meta): [string, ToolModule] => [`./${meta.id}/tool.ts`, { default: meta }]),
    ),
    1,
  );

const summariesOf = (...ids: string[]): ToolSummaries =>
  new Map(ids.map((id) => [id, { h1: `Tool ${id}`, subtitle: `Does ${id}.` }]));

const map = () => ({ p: "1" });

describe("nextStepLink", () => {
  const target = tool("target");
  const later = tool("later", { release: 2 });
  const spanishOnly = tool("spanish", { slugs: { en: "spanish", es: "espanol" } });
  const registry = registryOf(target, later, spanishOnly);
  const summaries = summariesOf("target", "later", "spanish");

  it("links to a live target with its name, subtitle and path", () => {
    const source = tool("source", { nextStep: { to: "target", map } });
    expect(nextStepLink(source, registry, summaries, "en")).toEqual({
      tool: target,
      path: "/target/",
      name: "Tool target",
      subtitle: "Does target.",
      note: "nextStep.inputs",
      settings: true,
    });
  });

  it("asks file tools for the file again", () => {
    const source = tool("source", { privacy: "files", nextStep: { to: "target", map } });
    expect(nextStepLink(source, registry, summaries, "en")?.note).toBe("nextStep.files");
  });

  it("claims no settings when the step passes none", () => {
    const files = tool("source", { privacy: "files", nextStep: { to: "target" } });
    expect(nextStepLink(files, registry, summaries, "en")).toMatchObject({
      note: "nextStep.filesPlain",
      settings: false,
    });
    const inputs = tool("source", { nextStep: { to: "target" } });
    expect(nextStepLink(inputs, registry, summaries, "en")?.note).toBe("nextStep.inputsPlain");
  });

  it("is null without a next step, or when the target isn't live", () => {
    expect(nextStepLink(tool("source"), registry, summaries, "en")).toBeNull();
    const toLater = tool("source", { nextStep: { to: "later", map } });
    expect(nextStepLink(toLater, registry, summaries, "en")).toBeNull();
  });

  it("links the English page, marked and named in the page's language, when the target has no page in the page locale", () => {
    // A real tool id: its Arabic name is in the reviewed UI strings (toolName.<id>).
    const investment = tool("investment-calculator");
    const toInvestment = tool("source", { nextStep: { to: "investment-calculator", map } });
    // A plain link: no island carries the values to another locale's page.
    const link = nextStepLink(
      toInvestment,
      registryOf(investment),
      summariesOf("investment-calculator"),
      "ar",
    );
    expect(link).toEqual({
      tool: investment,
      path: "/investment-calculator/",
      name: "حاسبة الاستثمار",
      hreflang: "en",
      settings: false,
      note: "nextStep.inputsPlain",
    });
    // No English subtitle on an Arabic page.
    expect(Object.hasOwn(link ?? {}, "subtitle")).toBe(false);
    const toTarget = tool("source", { nextStep: { to: "target", map } });
    const arabic = tool("target", { slugs: { en: "target", ar: "target" } });
    expect(nextStepLink(toTarget, registryOf(arabic), summaries, "ar")?.hreflang).toBeUndefined();
    expect(nextStepLink(toTarget, registryOf(arabic), summaries, "ar")?.path).toBe("/ar/target/");
  });

  it("throws with the tool id when a live target has no summary", () => {
    const source = tool("source", { nextStep: { to: "target", map } });
    expect(() => nextStepLink(source, registry, summariesOf("later"), "en")).toThrow(
      'No en summary (h1, subtitle) for linked tool "target"',
    );
  });

  it("throws, never shows a key or an English name, when a target in another locale has no name in the page's", () => {
    const source = tool("source", { nextStep: { to: "target", map } });
    expect(() => nextStepLink(source, registry, summaries, "ar")).toThrow(
      'No ar name ("toolName.target") for linked tool "target"',
    );
  });
});

describe("relatedLinks", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const live = ids.map((id) => tool(id));
  const later = tool("later", { release: 2 });
  const registry = registryOf(...live, later);
  const summaries = summariesOf(...ids, "later");
  const names = (source: ToolMeta) =>
    relatedLinks(source, registry, summaries, "en").map((link) => link.name);

  it("lists live tools in declared order with their paths", () => {
    const source = tool("source", { related: ["c", "later", "a", "b"] });
    expect(relatedLinks(source, registry, summaries, "en")).toEqual([
      { tool: live[2], path: "/c/", name: "Tool c", subtitle: "Does c." },
      { tool: live[0], path: "/a/", name: "Tool a", subtitle: "Does a." },
      { tool: live[1], path: "/b/", name: "Tool b", subtitle: "Does b." },
    ]);
  });

  it("shows the one or two that are live, and nothing when none is", () => {
    expect(names(tool("source", { related: ["later", "d"] }))).toEqual(["Tool d"]);
    expect(names(tool("source", { related: ["later"] }))).toEqual([]);
  });

  it("caps the list at six", () => {
    expect(names(tool("source", { related: ids }))).toEqual(
      ["a", "b", "c", "d", "e", "f"].map((id) => `Tool ${id}`),
    );
  });

  it("never links the page to itself", () => {
    expect(names(tool("a", { related: ["a", "b"] }))).toEqual(["Tool b"]);
  });

  it("links a tool without a page in the page locale to its English page, marked and named in the page's language", () => {
    const arabic = tool("arabic", { slugs: { en: "arabic", ar: "arabic" } });
    const english = ["mortgage-calculator", "retirement-calculator"].map((id) => tool(id));
    const source = tool("source", {
      related: ["mortgage-calculator", "arabic", "retirement-calculator"],
    });
    const links = relatedLinks(source, registryOf(arabic, ...english), summariesOf("arabic"), "ar");
    // Declared order kept; the Arabic page's own summary, the others' Arabic names and no subtitle.
    expect(
      links.map(({ path, name, subtitle, hreflang }) => ({ path, name, subtitle, hreflang })),
    ).toEqual([
      {
        path: "/mortgage-calculator/",
        name: "حاسبة القرض العقاري",
        subtitle: undefined,
        hreflang: "en",
      },
      { path: "/ar/arabic/", name: "Tool arabic", subtitle: "Does arabic.", hreflang: undefined },
      {
        path: "/retirement-calculator/",
        name: "حاسبة التقاعد",
        subtitle: undefined,
        hreflang: "en",
      },
    ]);
    expect(Object.hasOwn(links[1] ?? {}, "hreflang")).toBe(false);
    expect(Object.hasOwn(links[0] ?? {}, "subtitle")).toBe(false);
  });

  it("names every English-only tool an Arabic page links to in Arabic", async () => {
    // The site registry: every related and next-step card of every Arabic tool page.
    const { registry: site } = await import("../../tools/registry");
    const arabicTools = site.liveTools.filter((meta) => meta.slugs.ar !== undefined);
    const summaries = summariesOf(...arabicTools.map((meta) => meta.id));
    const links = arabicTools.flatMap((meta) => [
      ...relatedLinks(meta, site, summaries, "ar"),
      ...[nextStepLink(meta, site, summaries, "ar")].flatMap((link) => (link ? [link] : [])),
    ]);
    const english = links.filter((link) => link.hreflang === "en");
    // Today: the compound interest, loan and ROI pages' cards to eight English-only tools, and the
    // profit margin and markup pages' cards to the VAT calculator.
    expect(new Set(english.map((link) => link.tool.id)).size).toBe(9);
    for (const link of english) {
      expect(link.name, link.tool.id).toMatch(/^[\p{Script=Arabic} ]+$/u);
      expect(link.subtitle, link.tool.id).toBeUndefined();
    }
  });

  it("throws with the tool id when a live related tool has no summary", () => {
    const source = tool("source", { related: ["a", "b"] });
    expect(() => relatedLinks(source, registry, summariesOf("a"), "en")).toThrow(
      'No en summary (h1, subtitle) for linked tool "b"',
    );
  });
});

describe("hubLinks", () => {
  const exif = tool("exif");
  const resizer = tool("resizer", { slugs: { en: "image-resizer" } });
  const later = tool("later", { release: 2 });
  const savings = tool("savings", { category: "finance" });
  const spanishOnly = tool("spanish", { slugs: { en: "spanish", es: "espanol" } });
  const registry = registryOf(resizer, later, savings, exif, spanishOnly);
  const summaries = summariesOf("exif", "resizer", "later", "savings", "spanish");

  it("lists every live tool of the hub with its subtitle, in registry order", () => {
    expect(hubLinks("image", registry, summaries, "en")).toEqual([
      { tool: exif, path: "/exif/", name: "Tool exif", subtitle: "Does exif." },
      { tool: resizer, path: "/image-resizer/", name: "Tool resizer", subtitle: "Does resizer." },
      { tool: spanishOnly, path: "/spanish/", name: "Tool spanish", subtitle: "Does spanish." },
    ]);
  });

  it("leaves out tools without a slug in the locale", () => {
    expect(hubLinks("image", registryOf(exif, resizer), summaries, "es")).toEqual([]);
  });

  it("is empty for a hub without live tools", () => {
    expect(hubLinks("qr", registry, summaries, "en")).toEqual([]);
  });

  it("fails when a listed tool has no summary", () => {
    expect(() => hubLinks("finance", registry, summariesOf("exif"), "en")).toThrow(
      'No en summary (h1, subtitle) for linked tool "savings"',
    );
  });
});
