// Links to tools for ToolLayout's `next-step` and `related` slots and the tool list of a
// hub page.
// Targets come from the registry, live only. Names and subtitles come from the targets' content,
// which the route passes in as `summaries`. A hub lists the tools with a slug in the page locale; a
// related or next-step tool without a page in that locale links its default-locale page, which the
// link marks with `hreflang` and a visible language mark. That
// link reads in the page's language: the tool's name from the locale's UI strings
// (`toolName.<id>`) and no subtitle, whose only copy is in the target page's language.
import { i18nConfig, type Locale, localizedPath, t, type UiKey } from "../../i18n";
import type { ToolData } from "../../lib/content/schemas";
import type { Registry } from "../../tools/registry";
import type { CategoryId, ToolMeta } from "../../tools/types";

/** A tool's name (`h1`) and subtitle from its content file in the page locale. */
type ToolSummary = Pick<ToolData, "h1" | "subtitle">;

/** Summaries of the tools a page may link to, by tool id. */
export type ToolSummaries = ReadonlyMap<string, ToolSummary>;

export interface ToolLink {
  readonly tool: ToolMeta;
  readonly path: string;
  /** In the page locale, whichever page the link leads to. */
  readonly name: string;
  /** Left out when the link leads to the tool's page in another locale. */
  readonly subtitle?: string;
  /** Set when the link leads to the tool's page in another locale than the page's. */
  readonly hreflang?: Locale;
}

const MAX_RELATED = 6;

const inLocale = (tool: ToolMeta, locale: Locale): boolean => tool.slugs[locale] !== undefined;

function toLink(tool: ToolMeta, summaries: ToolSummaries, locale: Locale): ToolLink {
  if (!inLocale(tool, locale)) {
    const target = i18nConfig.defaultLocale;
    return {
      tool,
      path: localizedPath(tool.slugs, target),
      name: otherLocaleName(tool, locale),
      hreflang: target,
    };
  }
  const summary = summaries.get(tool.id);
  if (!summary) {
    throw new Error(`No ${locale} summary (h1, subtitle) for linked tool "${tool.id}"`);
  }
  return {
    tool,
    path: localizedPath(tool.slugs, locale),
    name: summary.h1,
    subtitle: summary.subtitle,
  };
}

/**
 * The page-locale name of a tool that has no page in that locale (`toolName.<id>`). The build
 * fails when it has none, rather than showing the key or an English name.
 */
function otherLocaleName(tool: ToolMeta, locale: Locale): string {
  const key = `toolName.${tool.id}` as UiKey;
  const name = t(key, {}, locale);
  if (name === key) throw new Error(`No ${locale} name ("${key}") for linked tool "${tool.id}"`);
  return name;
}

/**
 * The next-step target, or null when the tool has none or it isn't live. `note`
 * tells what carries over: files never do, so file tools ask for the file again; a step without
 * `map` passes no settings either (`settings: false`): its note claims none, and the card links
 * the plain path without an island.
 */
export function nextStepLink(
  tool: ToolMeta,
  registry: Registry,
  summaries: ToolSummaries,
  locale: Locale,
): (ToolLink & { readonly note: UiKey; readonly settings: boolean }) | null {
  const next = registry.nextStep(tool);
  if (!next) return null;
  const link = toLink(next.tool, summaries, locale);
  const label = tool.nextStep?.label;
  // A step to another locale's page is a plain link: no island carries the values across.
  const settings = tool.nextStep?.map !== undefined && link.hreflang === undefined;
  return {
    ...link,
    name: label ? t(label as UiKey, {}, locale) : link.name,
    note: settings ? `nextStep.${tool.privacy}` : `nextStep.${tool.privacy}Plain`,
    settings,
  };
}

/**
 * Up to six live related tools in declared order; the registry asks for 3–6 per live tool. Every
 * tool has a default-locale page, so none is left out for lacking a page in `locale`.
 */
export function relatedLinks(
  tool: ToolMeta,
  registry: Registry,
  summaries: ToolSummaries,
  locale: Locale,
): ToolLink[] {
  return registry
    .relatedTools(tool)
    .filter((related) => related.id !== tool.id)
    .slice(0, MAX_RELATED)
    .map((related) => toLink(related, summaries, locale));
}

/** Every live tool of a hub with a slug in `locale`, in registry order, with its one-line subtitle. */
export function hubLinks(
  hub: CategoryId,
  registry: Registry,
  summaries: ToolSummaries,
  locale: Locale,
): ToolLink[] {
  return registry
    .toolsByHub(hub)
    .filter((tool) => inLocale(tool, locale))
    .map((tool) => toLink(tool, summaries, locale));
}
