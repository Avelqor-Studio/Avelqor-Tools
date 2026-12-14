import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTokens } from "../styles/contrast";
import type { ToolIconName } from "./icons";
import {
  categoryColor,
  createRegistry,
  getHub,
  type RegistryInputs,
  registry,
  siteRoutes,
  type ToolModule,
  toolModules,
  validateRegistry,
} from "./registry";
import { CATEGORY_IDS, type ToolMeta } from "./types";

// Release 2 by default: not live in the fixtures' release 1, so the related-count rule for live
// tools stays out of tests about other rules.
function tool(id: string, overrides: Partial<ToolMeta> = {}): ToolMeta {
  return {
    id,
    category: "image",
    release: 2,
    slugs: { en: id },
    strings: [],
    related: [],
    nextStep: null,
    example: { compute: () => ({}) },
    stateKeys: {},
    sensitiveKeys: [],
    schema: { howTo: false },
    privacy: "files",
    icon: "wrench",
    needs: { worker: false, wasm: [] },
    ...overrides,
  };
}

function modules(...tools: ToolMeta[]): Record<string, ToolModule> {
  return Object.fromEntries(tools.map((meta) => [`./${meta.id}/tool.ts`, { default: meta }]));
}

// English-only hubs, so the fixtures don't depend on the site's HUB_LOCALES.
const englishHubs = CATEGORY_IDS.map((id) => ({ id, slugs: { en: id }, color: categoryColor(id) }));

// A valid, complete repo for the given tools; tests break one thing at a time.
function inputs(...tools: ToolMeta[]): RegistryInputs {
  return {
    modules: modules(...tools),
    contentFiles: tools.map((meta) => `tools/${meta.id}/en.md`),
    e2eSpecs: tools.map((meta) => `${meta.id}.spec.ts`),
    release: 1,
    hubs: englishHubs,
  };
}

const messages = (input: RegistryInputs) => validateRegistry(input).map((issue) => issue.message);

// The launch check: CI passes the repo variable SITE_LIVE, `pnpm check:launch`
// runs this file in Vitest mode "launch".
const launch = process.env["SITE_LIVE"] === "true" || import.meta.env.MODE === "launch";

describe(`registry rules on the repo${launch ? " (launch check)" : ""}`, () => {
  it("passes for every registered tool and content folder", () => {
    const contentFiles = globSync("**/*.md", { cwd: "src/content" }).map((path) =>
      path.replaceAll("\\", "/"),
    );
    const e2eSpecs = globSync("*.spec.ts", { cwd: "tests/e2e" });
    expect(validateRegistry({ modules: toolModules, contentFiles, e2eSpecs, launch })).toEqual([]);
  });
});

describe("registry rule fixtures", () => {
  it("passes a valid fixture", () => {
    const resizer = tool("image-resizer", { related: ["exif-remover"] });
    const exif = tool("exif-remover", {
      nextStep: { to: "image-resizer", map: () => ({}) },
      stateKeys: { keepOrientation: "o" },
      sensitiveKeys: ["keepOrientation"],
      jsBudget: { kb: 90, reason: "WASM decoder glue" },
    });
    expect(validateRegistry(inputs(resizer, exif))).toEqual([]);
  });

  it("fails on an unknown related id", () => {
    expect(validateRegistry(inputs(tool("image-resizer", { related: ["nope"] })))).toEqual([
      { where: "src/tools/image-resizer/tool.ts", message: 'related id "nope" is unknown' },
    ]);
  });

  it("fails on an unknown or self next-step id", () => {
    const map = () => ({});
    expect(messages(inputs(tool("a", { nextStep: { to: "b", map } })))).toEqual([
      'nextStep id "b" is unknown',
    ]);
    expect(messages(inputs(tool("a", { nextStep: { to: "a", map } })))).toEqual([
      "nextStep points at the tool itself",
    ]);
  });

  it("fails on a slug duplicated between tools", () => {
    const a = tool("a", { slugs: { en: "same-slug" } });
    const b = tool("b", { slugs: { en: "same-slug" } });
    expect(validateRegistry(inputs(a, b))).toEqual([
      {
        where: "src/tools/b/tool.ts",
        message: 'slug "same-slug" (en) is also used by tool "a"',
      },
    ]);
  });

  it("fails on a tool slug that is a hub slug", () => {
    expect(messages(inputs(tool("a", { slugs: { en: "finance" } })))).toEqual([
      'slug "finance" (en) is also used by hub "finance"',
    ]);
  });

  it("fails when en content is missing", () => {
    expect(messages({ ...inputs(tool("a")), contentFiles: [] })).toEqual([
      "content is missing for en: src/content/tools/a/en.md",
    ]);
  });

  it("fails when an e2e spec is missing", () => {
    expect(messages({ ...inputs(tool("a")), e2eSpecs: [] })).toEqual([
      "e2e spec is missing: tests/e2e/a.spec.ts",
    ]);
  });

  it("fails when the id doesn't match its folder", () => {
    expect(
      messages({ ...inputs(tool("a")), modules: { "./b/tool.ts": { default: tool("a") } } }),
    ).toEqual(['id "a" must match its folder name']);
  });

  it("keeps locale slugs and content files in step", () => {
    const withEs = tool("a", { slugs: { en: "a", es: "a-es" } });
    expect(messages(inputs(withEs))).toEqual([
      "slugs.es is set but src/content/tools/a/es.md is missing",
    ]);
    const base = inputs(tool("a"));
    expect(messages({ ...base, contentFiles: [...base.contentFiles, "tools/a/de.md"] })).toEqual([
      "src/content/tools/a/de.md exists but slugs.de is not set",
    ]);
  });

  it("fails on an icon that isn't in TOOL_ICONS", () => {
    const unknown = tool("a", { icon: "no-such-icon" as ToolIconName });
    expect(messages(inputs(unknown))).toEqual([
      'icon "no-such-icon" is unknown: add it to TOOL_ICONS in src/tools/icons.ts',
    ]);
  });

  describe("related tools", () => {
    const atLaunch = (...tools: ToolMeta[]) => messages({ ...inputs(...tools), launch: true });
    // Live tools in one category, each listing every other one.
    const liveSet = (...ids: string[]) =>
      ids.map((id) => tool(id, { release: 1, related: ids.filter((other) => other !== id) }));

    it("with 2 live tools in a category, each lists the other at launch", () => {
      const [a, b] = liveSet("a", "b") as [ToolMeta, ToolMeta];
      expect(atLaunch(a, b)).toEqual([]);
      const alone = { ...a, related: [] };
      const missing =
        'with fewer than 4 live tools in "image", related lists every other one: missing "b"';
      expect(atLaunch(alone, b)).toEqual([missing]);
      // A live tool in another category is not required, and may be listed.
      const other = tool("z", { release: 1, category: "finance" });
      expect(atLaunch(alone, b, other)).toEqual([missing]);
      expect(atLaunch({ ...a, related: ["b", "z"] }, b, other)).toEqual([]);
      // A tool alone in its category needs none.
      expect(atLaunch(other)).toEqual([]);
      // Before launch a live tool may list fewer.
      expect(messages(inputs(alone, b))).toEqual([]);
    });

    it("with 4 live tools in a category, each needs 3–6 related ids at launch", () => {
      const [a, ...rest] = liveSet("a", "b", "c", "d") as [ToolMeta, ...ToolMeta[]];
      expect(atLaunch(a, ...rest)).toEqual([]);
      expect(atLaunch({ ...a, related: ["b", "c"] }, ...rest)).toEqual([
        'with 4 or more live tools in "image", a live tool needs 3–6 related ids, found 2',
      ]);
      expect(atLaunch({ ...a, related: [] }, ...rest)).toEqual([
        'with 4 or more live tools in "image", a live tool needs 3–6 related ids, found 0',
      ]);
      expect(messages(inputs({ ...a, related: [] }, ...rest))).toEqual([]);
    });

    it("rejects a related id that is not a live tool at launch", () => {
      const [a, b] = liveSet("a", "b") as [ToolMeta, ToolMeta];
      const later = tool("x"); // release 2
      const listsLater = { ...a, related: ["b", "x"] };
      expect(atLaunch(listsLater, b, later)).toEqual(['related id "x" is not a live tool']);
      expect(messages(inputs(listsLater, b, later))).toEqual([]);
      // A tool that isn't live is not checked.
      expect(atLaunch(a, b, tool("y", { related: ["x"] }), later)).toEqual([]);
    });

    it("allows at most 6 related ids on every run", () => {
      const peers = ["b", "c", "d", "e", "f", "g", "h"].map((id) => tool(id, { release: 1 }));
      const all = peers.map((peer) => ({
        ...peer,
        related: ["a", ...peers.map((p) => p.id).filter((id) => id !== peer.id)].slice(0, 6),
      }));
      const tooMany = tool("a", { release: 1, related: ["b", "c", "d", "e", "f", "g", "h"] });
      for (const issues of [atLaunch(tooMany, ...all), messages(inputs(tooMany, ...all))]) {
        expect(issues).toEqual(["a live tool lists at most 6 related ids, found 7"]);
      }
      expect(atLaunch({ ...tooMany, related: ["b", "c", "d", "e", "f", "g"] }, ...all)).toEqual([]);
    });
  });

  it("checks fragment keys, sensitive keys and the JS budget", () => {
    const bad = tool("a", {
      stateKeys: { rate: "r", rounds: "r", version: "v" },
      sensitiveKeys: ["password"],
      jsBudget: { kb: 150, reason: " " },
    });
    expect(messages(inputs(bad))).toEqual([
      'stateKeys.rounds: fragment key "r" is used twice',
      'stateKeys.version: fragment key "v" must be lowercase alphanumeric, not "v"',
      'sensitiveKeys "password" is not a stateKeys field',
      "jsBudget.kb must be above 60 and at most 120",
      "jsBudget needs a reason",
    ]);
  });
});

describe("content folders", () => {
  it("fails when a folder has no en.md", () => {
    const contentFiles = ["categories/finance/es.md", "pages/about/de.md"];
    expect(validateRegistry({ ...inputs(), contentFiles })).toEqual([
      {
        where: "hub finance",
        message:
          "src/content/categories/finance/es.md exists but slugs.es is not set (HUB_LOCALES)",
      },
      { where: "src/content/categories/finance", message: "en.md is missing" },
      { where: "src/content/pages/about", message: "en.md is missing" },
    ]);
  });

  it("fails on content ids that aren't in the registry", () => {
    const contentFiles = ["tools/ghost/en.md", "categories/cooking/en.md", "pages/about/en.md"];
    expect(validateRegistry({ ...inputs(), contentFiles })).toEqual([
      { where: "src/content/tools/ghost", message: 'no tool "ghost" in the registry' },
      {
        where: "src/content/categories/cooking",
        message:
          '"cooking" is not a category id (finance, business, image, qr, developer, text, pdf, time, school)',
      },
    ]);
  });
});

describe("category colors", () => {
  const themes = parseTokens(readFileSync("src/styles/tokens.css", "utf8"));

  it.each(CATEGORY_IDS)("%s has icon and plate tokens in both modes", (id) => {
    const { color } = getHub(id);
    expect(color).toEqual({ icon: `--cat-${id}-icon`, bg: `--cat-${id}-bg` });
    expect(categoryColor(id)).toEqual(color);
    for (const scheme of ["light", "dark"] as const) {
      expect(themes[scheme].has(color.icon), `${scheme} ${color.icon}`).toBe(true);
      expect(themes[scheme].has(color.bg), `${scheme} ${color.bg}`).toBe(true);
    }
  });
});

describe("derived helpers", () => {
  const map = () => ({ w: "800" });
  const resizer = tool("image-resizer", {
    release: 1,
    related: ["exif-remover", "heic-to-jpg", "invoice"],
  });
  const heic = tool("heic-to-jpg", { release: 1, nextStep: { to: "image-resizer", map } });
  const exif = tool("exif-remover", { release: 1, nextStep: { to: "invoice", map } });
  const invoice = tool("invoice", { category: "business", release: 3 });
  const registry = createRegistry(modules(resizer, heic, exif, invoice), 1);

  it("sorts tools and separates live ones", () => {
    expect(registry.tools.map((meta) => meta.id)).toEqual([
      "exif-remover",
      "heic-to-jpg",
      "image-resizer",
      "invoice",
    ]);
    expect(registry.liveTools).not.toContain(invoice);
    expect(registry.isLive("invoice")).toBe(false);
    expect(registry.getTool("invoice")).toBe(invoice);
  });

  it("lists live tools by hub and only hubs with a live tool", () => {
    expect(registry.toolsByHub("image")).toEqual([exif, heic, resizer]);
    expect(registry.toolsByHub("business")).toEqual([]);
    expect(registry.liveHubs()).toEqual([
      { id: "image", slugs: { en: "image" }, color: categoryColor("image") },
    ]);
    expect(
      createRegistry(modules(invoice), 3)
        .liveHubs()
        .map((hub) => hub.id),
    ).toEqual(["business"]);
  });

  it("keeps related tools in declared order and drops ones that aren't live", () => {
    expect(registry.relatedTools(resizer)).toEqual([exif, heic]);
  });

  it("hides a next step whose target isn't live", () => {
    expect(registry.nextStep(heic)).toEqual({ tool: resizer, map });
    expect(registry.nextStep(exif)).toBeNull();
    expect(registry.nextStep(resizer)).toBeNull();
  });
});

describe("siteRoutes", () => {
  const live = (id: string, overrides: Partial<ToolMeta> = {}) =>
    tool(id, { release: 1, ...overrides });
  const routesOf = (...tools: ToolMeta[]) =>
    siteRoutes(createRegistry(modules(...tools), 1), "en").map((route) =>
      route.kind === "tool"
        ? `tool ${route.slug} ${route.tool.id}`
        : `hub ${route.slug} ${route.tools.map(({ id }) => id).join(",")}`,
    );

  it("serves nothing when no tool is live", () => {
    expect(routesOf()).toEqual([]);
    expect(routesOf(tool("later"), tool("qr-later", { category: "qr" }))).toEqual([]);
  });

  it("serves live tools and only the hubs that have one", () => {
    expect(
      routesOf(
        live("resizer"),
        live("exif"),
        tool("later", { category: "qr" }),
        live("savings", { category: "finance", slugs: { en: "savings", es: "ahorro" } }),
      ),
    ).toEqual([
      "tool exif exif",
      "tool resizer resizer",
      "tool savings savings",
      "hub finance savings",
      "hub image exif,resizer",
    ]);
  });

  it("serves only the tools with a slug in the locale", () => {
    const spanish = siteRoutes(
      createRegistry(modules(live("a", { slugs: { en: "a", es: "a-es" } }), live("b")), 1),
      "es",
    );
    expect(spanish.map((route) => route.slug)).toEqual(["a-es"]);
  });

  it("fails when a tool and a hub claim one slug", () => {
    expect(() => routesOf(live("resizer", { slugs: { en: "image" } }))).toThrow(
      'Route "/image/" is claimed by tool "resizer" and hub "image"',
    );
  });

  it("fails when two tools claim one slug", () => {
    expect(() =>
      routesOf(live("a", { slugs: { en: "same" } }), live("b", { slugs: { en: "same" } })),
    ).toThrow('Route "/same/" is claimed by tool "a" and tool "b"');
  });

  it("builds from the site registry without a collision", () => {
    expect(() => siteRoutes(registry, "en")).not.toThrow();
  });

  it("serves a hub in another locale only with its slug there", () => {
    // Finance has an Arabic slug (HUB_LOCALES), Image has none, so only Finance is served.
    const arabic = siteRoutes(
      createRegistry(
        modules(
          live("a", { category: "finance", slugs: { en: "a", ar: "a" } }),
          live("b", { category: "image", slugs: { en: "b", ar: "b" } }),
        ),
        1,
      ),
      "ar",
    );
    expect(arabic.map((route) => `${route.kind} ${route.slug}`)).toEqual([
      "tool a",
      "tool b",
      "hub finance",
    ]);
    const site = siteRoutes(registry, "ar").map((route) => `${route.kind} ${route.slug}`);
    expect(site).toEqual([
      "tool break-even-calculator",
      "tool compound-interest-calculator",
      "tool loan-calculator",
      "tool markup-calculator",
      "tool profit-margin-calculator",
      "tool roi-calculator",
      "tool vat-calculator",
      "hub finance",
      "hub business",
    ]);
  });
});

describe("hub slugs per locale", () => {
  const finance = (slugs: Record<string, string>) => ({
    id: "finance" as const,
    slugs,
    color: categoryColor("finance"),
  });
  const hubIssues = (slugs: Record<string, string>, contentFiles: string[]) =>
    validateRegistry({ ...inputs(), contentFiles, hubs: [finance(slugs)] });

  it("translates only the finance and business hubs, into Arabic", () => {
    const arabic: readonly string[] = ["finance", "business"];
    for (const id of CATEGORY_IDS)
      expect(getHub(id).slugs).toEqual(arabic.includes(id) ? { en: id, ar: id } : { en: id });
  });

  it("needs the reviewed copy for a hub's Arabic slug, and the slug for its copy", () => {
    expect(hubIssues({ en: "finance", ar: "finance" }, ["categories/finance/en.md"])).toEqual([
      {
        where: "hub finance",
        message: "slugs.ar is set but src/content/categories/finance/ar.md is missing",
      },
    ]);
    expect(
      hubIssues({ en: "finance" }, ["categories/finance/en.md", "categories/finance/ar.md"]),
    ).toEqual([
      {
        where: "hub finance",
        message:
          "src/content/categories/finance/ar.md exists but slugs.ar is not set (HUB_LOCALES)",
      },
    ]);
    expect(
      hubIssues({ en: "finance", ar: "finance" }, [
        "categories/finance/en.md",
        "categories/finance/ar.md",
      ]),
    ).toEqual([]);
  });
});
