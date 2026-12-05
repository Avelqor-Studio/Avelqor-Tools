import type { Locale, Slugs } from "../i18n";
import { TOOL_TILES } from "../tool-icons";
import { TOOL_ICONS } from "./icons";
import {
  CATEGORY_IDS,
  type CategoryColor,
  type CategoryId,
  type NextStep,
  type Release,
  type ToolMeta,
} from "./types";

// Tool registry: every src/tools/<id>/tool.ts, plus the hubs. Home search, hubs,
// related tools, next-step cards, breadcrumbs, sitemap, hreflang and JSON-LD derive from it.

/** Tools with `release` up to this one are live in the current build. */
const CURRENT_RELEASE: Release = 1;

export interface ToolModule {
  readonly default: ToolMeta;
}

export interface Hub {
  readonly id: CategoryId;
  readonly slugs: Slugs;
  /** Required: every category has its icon and plate colors. */
  readonly color: CategoryColor;
}

/** The color tokens of a category, for its icons and their plates only. */
export function categoryColor(id: CategoryId): CategoryColor {
  return { icon: `--cat-${id}-icon`, bg: `--cat-${id}-bg` };
}

/**
 * The locales besides English each hub is published in. A locale is listed once the hub's reviewed
 * copy `src/content/categories/<id>/<locale>.md` exists; validateRegistry checks both
 * ways, as for a tool's `slugs`. Every locale uses the English slug.
 */
const HUB_LOCALES: Readonly<Partial<Record<CategoryId, readonly Locale[]>>> = {
  finance: ["ar"],
  business: ["ar"],
};

// Hubs live at /<id>/ in English and at /<locale>/<id>/ in each locale of HUB_LOCALES.
const HUBS: readonly Hub[] = CATEGORY_IDS.map((id) => ({
  id,
  slugs: Object.fromEntries([["en", id], ...(HUB_LOCALES[id] ?? []).map((l) => [l, id])]),
  color: categoryColor(id),
}));

/** The hub of a category, live or not. A live tool's hub is always live. */
export function getHub(id: CategoryId): Hub {
  const hub = HUBS.find((candidate) => candidate.id === id);
  if (!hub) throw new Error(`Unknown category "${id}"`);
  return hub;
}

export interface Registry {
  /** Every registered tool, live or not, sorted by id. */
  readonly tools: readonly ToolMeta[];
  readonly liveTools: readonly ToolMeta[];
  getTool(id: string): ToolMeta | undefined;
  isLive(id: string): boolean;
  /** Live tools in a hub. */
  toolsByHub(category: CategoryId): readonly ToolMeta[];
  /** Hubs with at least one live tool, in hub order. */
  liveHubs(): readonly Hub[];
  /** Live related tools, in declared order. */
  relatedTools(tool: ToolMeta): readonly ToolMeta[];
  /** The next-step target and its state mapping, or null when there is none or it isn't live. */
  nextStep(tool: ToolMeta): { readonly tool: ToolMeta; readonly map: NextStep["map"] } | null;
}

export function createRegistry(
  modules: Readonly<Record<string, ToolModule>>,
  release: Release = CURRENT_RELEASE,
): Registry {
  const tools = Object.values(modules)
    .map((module) => module.default)
    .sort((a, b) => a.id.localeCompare(b.id));
  const liveTools = tools.filter((tool) => tool.release <= release);
  const live = new Map(liveTools.map((tool) => [tool.id, tool]));

  return {
    tools,
    liveTools,
    getTool: (id) => tools.find((tool) => tool.id === id),
    isLive: (id) => live.has(id),
    toolsByHub: (category) => liveTools.filter((tool) => tool.category === category),
    liveHubs: () => HUBS.filter((hub) => liveTools.some((tool) => tool.category === hub.id)),
    relatedTools: (tool) => tool.related.flatMap((id) => live.get(id) ?? []),
    nextStep: (tool) => {
      const target = tool.nextStep && live.get(tool.nextStep.to);
      return tool.nextStep && target ? { tool: target, map: tool.nextStep.map } : null;
    },
  };
}

/** A page served by src/pages/[slug].astro: a live tool, or a hub with live tools. */
export type SiteRoute =
  | { readonly kind: "tool"; readonly slug: string; readonly tool: ToolMeta }
  | {
      readonly kind: "hub";
      readonly slug: string;
      readonly hub: Hub;
      readonly tools: readonly ToolMeta[];
    };

/** Whether a hub is published in `locale`: it has a slug there and a live tool with one there. */
function hubInLocale(registry: Registry, hub: Hub, locale: Locale): boolean {
  return (
    hub.slugs[locale] !== undefined &&
    registry.toolsByHub(hub.id).some((tool) => tool.slugs[locale] !== undefined)
  );
}

/**
 * The flat `/<slug>/` pages of a locale: every live tool with a slug in it, then every
 * hub with a slug and a live tool in it. Throws when two pages claim one slug, which fails
 * the build.
 */
export function siteRoutes(registry: Registry, locale: Locale): SiteRoute[] {
  const routes: SiteRoute[] = [];
  const owners = new Map<string, string>();
  const add = (route: SiteRoute, owner: string) => {
    const other = owners.get(route.slug);
    if (other) throw new Error(`Route "/${route.slug}/" is claimed by ${other} and ${owner}`);
    owners.set(route.slug, owner);
    routes.push(route);
  };
  for (const tool of registry.liveTools) {
    const slug = tool.slugs[locale];
    if (slug) add({ kind: "tool", slug, tool }, `tool "${tool.id}"`);
  }
  for (const hub of registry.liveHubs()) {
    const slug = hub.slugs[locale];
    if (slug && hubInLocale(registry, hub, locale))
      add({ kind: "hub", slug, hub, tools: registry.toolsByHub(hub.id) }, `hub "${hub.id}"`);
  }
  return routes;
}

export const toolModules = import.meta.glob<ToolModule>("./*/tool.ts", { eager: true });

/** @public Read by the routes, layouts and generated files built from the registry. */
export const registry = createRegistry(toolModules);

// --- Validation ----------------------------------------------------------------
// Description length, FAQ count and the worked example are frontmatter rules, enforced by
// the content collection schemas when `astro build` runs.

export interface RegistryInputs {
  /** `import.meta.glob` result, keyed by `./<id>/tool.ts`. */
  readonly modules: Readonly<Record<string, ToolModule>>;
  /** Content files relative to src/content with "/" separators: `tools/<id>/<locale>.md`. */
  readonly contentFiles: readonly string[];
  /** File names in tests/e2e. */
  readonly e2eSpecs: readonly string[];
  /** The current release, which decides which tools are live. */
  readonly release?: Release;
  /**
   * The launch check (amended 2026-11-03): a live tool's related ids must be live
   * tools; in a category with fewer than 4 live tools they include every other live tool in it,
   * from 4 on there are at least 3. Set when the repo variable SITE_LIVE is "true" and by
   * `pnpm check:launch`; the 6 maximum always applies.
   */
  readonly launch?: boolean;
  /** The hubs to check; the site's by default. */
  readonly hubs?: readonly Hub[];
}

export interface RegistryIssue {
  readonly where: string;
  readonly message: string;
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FRAGMENT_KEY = /^[a-z][a-z0-9]*$/;
/** Initial JS budget of a page without an override, in KB; scripts/js-budget.ts. */
export const JS_BUDGET_DEFAULT_KB = 60;
const JS_BUDGET_MAX_KB = 120;
// A live tool's page lists up to 6 related tools, checked on every run. At
// launch: with fewer than RELATED_ALL_BELOW live tools in its category, every
// other live tool in it; from then on at least RELATED_MIN.
const RELATED_MIN = 3;
const RELATED_MAX = 6;
const RELATED_ALL_BELOW = 4;

// collection → id → locales with a file
function indexContent(files: readonly string[]): Map<string, Map<string, Set<string>>> {
  const index = new Map<string, Map<string, Set<string>>>();
  for (const file of files) {
    // Malformed paths are reported by scripts/content-lint.ts.
    const [collection, id, name, ...rest] = file.split("/");
    if (!collection || !id || !name?.endsWith(".md") || rest.length > 0) continue;
    const ids = index.get(collection) ?? new Map<string, Set<string>>();
    index.set(collection, ids);
    const locales = ids.get(id) ?? new Set<string>();
    ids.set(id, locales);
    locales.add(name.slice(0, -3));
  }
  return index;
}

export function validateRegistry({
  modules,
  contentFiles,
  e2eSpecs,
  release = CURRENT_RELEASE,
  launch = false,
  hubs = HUBS,
}: RegistryInputs): RegistryIssue[] {
  const issues: RegistryIssue[] = [];
  const add = (where: string, message: string) => issues.push({ where, message });

  const tools = Object.entries(modules)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, module]) => ({ where: `src/tools/${path.slice(2)}`, path, tool: module.default }));
  const ids = new Set(tools.map(({ tool }) => tool.id));
  const live = tools.filter(({ tool }) => tool.release <= release).map(({ tool }) => tool);
  const liveIds = new Set(live.map((tool) => tool.id));
  const content = indexContent(contentFiles);
  const toolContent = content.get("tools") ?? new Map<string, Set<string>>();

  // Tools and hubs share the flat /<slug>/ namespace per locale.
  const slugOwners = new Map<string, string>();
  const claimSlug = (where: string, owner: string, locale: string, slug: string) => {
    const key = `${locale}:${slug}`;
    const other = slugOwners.get(key);
    if (other) add(where, `slug "${slug}" (${locale}) is also used by ${other}`);
    else slugOwners.set(key, owner);
  };
  const hubContent = content.get("categories") ?? new Map<string, Set<string>>();
  for (const hub of hubs) {
    const where = `hub ${hub.id}`;
    for (const [locale, slug] of Object.entries(hub.slugs)) {
      claimSlug(where, `hub "${hub.id}"`, locale, slug);
    }
    // A hub's translated slug ⇔ its reviewed copy, as for a tool.
    const locales = hubContent.get(hub.id) ?? new Set<string>();
    for (const locale of Object.keys(hub.slugs)) {
      if (locale !== "en" && !locales.has(locale))
        add(
          where,
          `slugs.${locale} is set but src/content/categories/${hub.id}/${locale}.md is missing`,
        );
    }
    for (const locale of locales) {
      if (!Object.hasOwn(hub.slugs, locale))
        add(
          where,
          `src/content/categories/${hub.id}/${locale}.md exists but slugs.${locale} is not set (HUB_LOCALES)`,
        );
    }
  }

  for (const { where, path, tool } of tools) {
    if (!KEBAB.test(tool.id)) add(where, `id "${tool.id}" must be kebab-case`);
    if (path !== `./${tool.id}/tool.ts`) add(where, `id "${tool.id}" must match its folder name`);

    for (const [locale, slug] of Object.entries(tool.slugs)) {
      if (!KEBAB.test(slug)) add(where, `slug "${slug}" (${locale}) must be kebab-case`);
      claimSlug(where, `tool "${tool.id}"`, locale, slug);
    }

    for (const id of tool.related) {
      if (id === tool.id) add(where, "related lists the tool itself");
      else if (!ids.has(id)) add(where, `related id "${id}" is unknown`);
    }
    const relatedCount = tool.related.length;
    if (liveIds.has(tool.id)) {
      if (relatedCount > RELATED_MAX) {
        add(where, `a live tool lists at most ${RELATED_MAX} related ids, found ${relatedCount}`);
      }
      if (launch) {
        for (const id of tool.related) {
          if (id !== tool.id && ids.has(id) && !liveIds.has(id)) {
            add(where, `related id "${id}" is not a live tool`);
          }
        }
        const peers = live.filter((other) => other.category === tool.category);
        if (peers.length < RELATED_ALL_BELOW) {
          const missing = peers
            .filter((other) => other.id !== tool.id && !tool.related.includes(other.id))
            .map((other) => `"${other.id}"`);
          if (missing.length > 0) {
            add(
              where,
              `with fewer than ${RELATED_ALL_BELOW} live tools in "${tool.category}", related lists every other one: missing ${missing.join(", ")}`,
            );
          }
        } else if (relatedCount < RELATED_MIN) {
          add(
            where,
            `with ${RELATED_ALL_BELOW} or more live tools in "${tool.category}", a live tool needs ${RELATED_MIN}–${RELATED_MAX} related ids, found ${relatedCount}`,
          );
        }
      }
    }
    if (tool.nextStep) {
      const { to } = tool.nextStep;
      if (to === tool.id) add(where, "nextStep points at the tool itself");
      else if (!ids.has(to)) add(where, `nextStep id "${to}" is unknown`);
    }

    const locales = toolContent.get(tool.id) ?? new Set<string>();
    if (!locales.has("en"))
      add(where, `content is missing for en: src/content/tools/${tool.id}/en.md`);
    for (const locale of Object.keys(tool.slugs)) {
      if (locale !== "en" && !locales.has(locale)) {
        add(
          where,
          `slugs.${locale} is set but src/content/tools/${tool.id}/${locale}.md is missing`,
        );
      }
    }
    for (const locale of locales) {
      if (!Object.hasOwn(tool.slugs, locale)) {
        add(
          where,
          `src/content/tools/${tool.id}/${locale}.md exists but slugs.${locale} is not set`,
        );
      }
    }

    if (!e2eSpecs.includes(`${tool.id}.spec.ts`)) {
      add(where, `e2e spec is missing: tests/e2e/${tool.id}.spec.ts`);
    }

    const fragmentKeys = new Set<string>();
    for (const [field, key] of Object.entries(tool.stateKeys)) {
      if (!FRAGMENT_KEY.test(key) || key === "v") {
        add(
          where,
          `stateKeys.${field}: fragment key "${key}" must be lowercase alphanumeric, not "v"`,
        );
      } else if (fragmentKeys.has(key)) {
        add(where, `stateKeys.${field}: fragment key "${key}" is used twice`);
      }
      fragmentKeys.add(key);
    }
    for (const field of tool.sensitiveKeys) {
      if (!Object.hasOwn(tool.stateKeys, field)) {
        add(where, `sensitiveKeys "${field}" is not a stateKeys field`);
      }
    }

    if (!Object.hasOwn(TOOL_ICONS, tool.icon)) {
      add(where, `icon "${tool.icon}" is unknown: add it to TOOL_ICONS in src/tools/icons.ts`);
    }
    if (tool.tile !== undefined && !Object.hasOwn(TOOL_TILES, tool.tile)) {
      add(where, `tile "${tool.tile}" is unknown: add it to TOOL_TILES in src/tool-icons`);
    }

    if (tool.jsBudget) {
      const { kb, reason } = tool.jsBudget;
      if (!(kb > JS_BUDGET_DEFAULT_KB && kb <= JS_BUDGET_MAX_KB)) {
        add(
          where,
          `jsBudget.kb must be above ${JS_BUDGET_DEFAULT_KB} and at most ${JS_BUDGET_MAX_KB}`,
        );
      }
      if (reason.trim() === "") add(where, "jsBudget needs a reason");
    }
  }

  const categoryIds: readonly string[] = CATEGORY_IDS;
  for (const [collection, folders] of content) {
    for (const [id, locales] of folders) {
      const where = `src/content/${collection}/${id}`;
      const registered = collection === "tools" && ids.has(id);
      // A registered tool's missing en.md is already reported against its tool.ts.
      if (!locales.has("en") && !registered) add(where, "en.md is missing");
      if (collection === "tools" && !registered) add(where, `no tool "${id}" in the registry`);
      if (collection === "categories" && !categoryIds.includes(id)) {
        add(where, `"${id}" is not a category id (${CATEGORY_IDS.join(", ")})`);
      }
    }
  }

  return issues;
}
