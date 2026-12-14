import { describe, expect, it } from "vitest";
import { type Locale, missingUiKeys } from "../../i18n";
import arClient from "../../i18n/ui.ar.json";
import arBreakEven from "../../i18n/ui.breakeven.ar.json";
import en from "../../i18n/ui.en.json";
import arMargin from "../../i18n/ui.margin.ar.json";
import arRoi from "../../i18n/ui.roi.ar.json";
import arServer from "../../i18n/ui.server.ar.json";
import arVat from "../../i18n/ui.vat.ar.json";
import {
  createRegistry,
  getHub,
  type SiteRoute,
  registry as siteRegistry,
} from "../../tools/registry";
import type { ToolMeta } from "../../tools/types";
import { authorLink, createSiteContext } from ".";
import { assertTrail, uiScope } from "./publish";

// Test-only tools on a fixture locale setup: a published Arabic calculator and an
// unpublished one.
function tool(id: string, strings: string[], ar = false): ToolMeta {
  return {
    id,
    category: "finance",
    release: 1,
    slugs: ar ? { en: id, ar: id } : { en: id },
    strings,
    related: [],
    nextStep: null,
    example: { compute: () => ({}) },
    stateKeys: {},
    sensitiveKeys: [],
    schema: { howTo: false },
    privacy: "inputs",
    icon: "calculator",
    needs: { worker: false, wasm: [] },
  };
}

const published = tool("published", ["ci"], true);
const unpublished = tool("unpublished", ["ln", "pr"]);
const registry = createRegistry({
  "./published/tool.ts": { default: published },
  "./unpublished/tool.ts": { default: unpublished },
});

describe("uiScope", () => {
  it("names the published tools' strings and every tool's claim", () => {
    expect(uiScope([published], registry)).toEqual({
      published: ["ci"],
      claimed: ["ci", "ln", "pr"],
    });
    expect(uiScope([], registry).published).toEqual([]);
  });
});

describe("the reviewed Arabic strings", () => {
  // Every published Arabic page is the chrome, the loan calculator (`ln`), a Business tool
  // (`pr`, `pm`, `mu`, `be` and the growth shell's `gr.error.whole`), or the ROI
  // (`ri`), compound interest (`ci`) or VAT (`vt`) calculator: the files hold exactly the keys the
  // scoped gate asks for there, and no other.
  const published = siteRegistry.liveTools.filter((meta) => meta.slugs.ar !== undefined);
  const scope = uiScope(published, siteRegistry);

  it("cover every key the Arabic pages need", () => {
    expect(published.map((meta) => meta.id)).toEqual([
      "break-even-calculator",
      "compound-interest",
      "loan-calculator",
      "markup-calculator",
      "profit-margin-calculator",
      "roi-calculator",
      "vat-calculator",
    ]);
    expect(missingUiKeys("ar", undefined, scope)).toEqual([]);
  });

  it("hold no key those pages don't need", () => {
    const needed = missingUiKeys("ar", { en, ar: {} }, scope);
    const reviewed = [arClient, arServer, arMargin, arBreakEven, arRoi, arVat].flatMap((file) =>
      Object.keys(file),
    );
    expect(reviewed.toSorted()).toEqual(needed.toSorted());
    const count = (pattern: RegExp) => needed.filter((key) => pattern.test(key)).length;
    expect(count(/^ln\./)).toBe(58);
    expect(count(/^(pr|pm|mu)\./)).toBe(33);
    expect(count(/^be\./)).toBe(24);
    expect(needed.filter((key) => key.startsWith("gr."))).toEqual(["gr.error.whole"]);
    expect(count(/^ri\./)).toBe(21);
    expect(count(/^ci\./)).toBe(63);
    expect(count(/^vt\./)).toBe(38);
    // The chrome, with the Arabic names of 23 tools (`toolName.*`): the English-only tools' and the
    // VAT calculator's, which the build asks for because every server string is chrome.
    expect(count(/^toolName\./)).toBe(23);
    expect(count(/^(?!ln\.|pr\.|pm\.|mu\.|be\.|gr\.|ri\.|ci\.|vt\.)/)).toBe(193);
  });
});

describe("assertTrail", () => {
  const toolRoute: SiteRoute = { kind: "tool", slug: "published", tool: published };
  const hubRoute: SiteRoute = {
    kind: "hub",
    slug: "finance",
    hub: getHub("finance"),
    tools: [published],
  };
  const homes = { en: "", ar: "" };

  it("passes a tool page whose locale home and hub are published", () => {
    expect(() => assertTrail([toolRoute, hubRoute], "ar", homes)).not.toThrow();
  });

  it("fails a tool page whose breadcrumb would link an unbuilt home or hub", () => {
    expect(() => assertTrail([toolRoute, hubRoute], "ar", { en: "" })).toThrow(
      'Tool "published" is published in "ar", but the "ar" home is not (localeHomes)',
    );
    expect(() => assertTrail([toolRoute], "ar", homes)).toThrow(
      'Tool "published" is published in "ar", but its hub "finance" is not (HUB_LOCALES)',
    );
  });

  it("always passes in English and with no tool page", () => {
    expect(() => assertTrail([toolRoute], "en", { en: "" })).not.toThrow();
    expect(() => assertTrail([], "ar", { en: "" })).not.toThrow();
  });
});

describe("the tools directory per locale", () => {
  const directory = (locale: Locale, homes: Record<string, string>) =>
    createSiteContext({
      locale,
      registry: createRegistry({}),
      texts: new Map(),
      pages: new Map(),
      blog: false,
      homes,
    }).directory;

  it("is published in English with its home, and not in Arabic even with an Arabic home", () => {
    expect(directory("en", { en: "" })).toBe(true);
    expect(directory("ar", { en: "", ar: "" })).toBe(false);
    expect(directory("ar", { en: "" })).toBe(false);
  });
});

describe("authorLink (the byline)", () => {
  const site = (locale: Locale, authorIn: Locale[]) =>
    createSiteContext({
      locale,
      registry: createRegistry({}),
      texts: new Map(),
      pages: new Map([["who-built-this", new Set(authorIn)]]),
      blog: false,
      homes: { en: "" },
    });

  it("links the author page in the page locale where it is published", () => {
    expect(authorLink(site("en", ["en"]))).toEqual({ href: "/who-built-this/" });
    expect(authorLink(site("ar", ["en", "ar"]))).toEqual({ href: "/ar/who-built-this/" });
  });

  it("links the English page with hreflang from a locale without one, never an unbuilt page", () => {
    expect(authorLink(site("ar", ["en"]))).toEqual({ href: "/who-built-this/", hreflang: "en" });
    expect(authorLink(site("ar", []))).toBeNull();
  });
});
