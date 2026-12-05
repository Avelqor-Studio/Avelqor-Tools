// Build-time loaders over the content collections (Astro only: imports astro:content). Each result
// is computed once per locale and build, because every page's header and footer read it.
import { getCollection, getEntry } from "astro:content";
import { i18nConfig, type Locale, localeHomes } from "../../i18n";
import { registry } from "../../tools/registry";
import type { ToolText } from "../catalog";
import type { ToolData } from "../content/schemas";
import { exampleResolver, fillBodyHtml, resolveToolData } from "../content/worked-example";
import { createSiteContext, SITE_PAGE_IDS, type SiteContext, type SitePageId } from ".";

export interface ToolPageContent {
  readonly data: ToolData;
  readonly body: string;
}

const toolPagesCache = new Map<Locale, Promise<ReadonlyMap<string, ToolPageContent>>>();

/**
 * Every live tool's page copy in `locale`, filled from one run of its logic, for
 * the tools that have a slug there.
 */
export function loadToolPages(locale: Locale): Promise<ReadonlyMap<string, ToolPageContent>> {
  const cached = toolPagesCache.get(locale);
  if (cached) return cached;
  const loading = (async () => {
    const pages = new Map<string, ToolPageContent>();
    for (const tool of registry.liveTools) {
      if (tool.slugs[locale] === undefined) continue;
      const entry = await getEntry("tools", `${tool.id}/${locale}`);
      if (!entry) throw new Error(`No content for tool "${tool.id}" in ${locale}`);
      const html = entry.rendered?.html;
      if (html === undefined) throw new Error(`Content of tool "${tool.id}" was not rendered`);
      const resolve = exampleResolver(tool, entry.data.example, locale);
      pages.set(tool.id, {
        data: resolveToolData(tool, entry.data, locale, resolve),
        body: fillBodyHtml(tool, html, resolve),
      });
    }
    return pages;
  })();
  toolPagesCache.set(locale, loading);
  return loading;
}

/** Whether a content entry is published: never a draft in a production build. */
const isPublished = (data: { readonly draft: boolean }) => !data.draft || import.meta.env.DEV;

/** Text-page ids and the locales they are published in. `licenses` is an .astro page (English). */
export async function publishedPages(): Promise<ReadonlyMap<SitePageId, ReadonlySet<Locale>>> {
  const pages = new Map<SitePageId, Set<Locale>>([["licenses", new Set<Locale>(["en"])]]);
  const known: readonly string[] = SITE_PAGE_IDS;
  for (const entry of await getCollection("pages")) {
    const [id = "", locale = ""] = entry.id.split("/");
    if (!known.includes(id) || !isPublished(entry.data)) continue;
    const locales = pages.get(id as SitePageId) ?? new Set<Locale>();
    locales.add(locale as Locale);
    pages.set(id as SitePageId, locales);
  }
  return pages;
}

/** Published articles in `locale`, newest first. */
export async function publishedArticles(locale: Locale) {
  const entries = await getCollection(
    "articles",
    (entry) => entry.id.endsWith(`/${locale}`) && isPublished(entry.data),
  );
  return entries.sort((a, b) => b.data.published.getTime() - a.data.published.getTime());
}

const contextCache = new Map<Locale, Promise<SiteContext>>();

/** The site context of `locale` for the header, footer and search (src/lib/site). */
export function loadSiteContext(locale: Locale): Promise<SiteContext> {
  const cached = contextCache.get(locale);
  if (cached) return cached;
  const loading = (async (): Promise<SiteContext> => {
    const toolPages = await loadToolPages(locale);
    const texts = new Map<string, ToolText>(
      [...toolPages].map(([id, { data }]) => [
        id,
        { h1: data.h1, subtitle: data.subtitle, primaryKeyword: data.primaryKeyword },
      ]),
    );
    return createSiteContext({
      locale,
      registry,
      texts,
      pages: await publishedPages(),
      blog: (await publishedArticles(locale)).length > 0,
      homes: localeHomes,
    });
  })();
  contextCache.set(locale, loading);
  return loading;
}

/** Locales where /tools/ and /blog/ are published, for the language switcher. */
export async function sectionLocales(): Promise<{
  readonly tools: readonly Locale[];
  readonly blog: readonly Locale[];
}> {
  const contexts = await Promise.all(i18nConfig.enabled.map((locale) => loadSiteContext(locale)));
  return {
    tools: contexts.filter((c) => c.directory && c.catalog.length > 0).map((c) => c.locale),
    blog: contexts.filter((c) => c.blog).map((c) => c.locale),
  };
}

/** Locales an article is published in (`<id>/<locale>.md`, not a draft in production). */
export async function articleLocales(id: string): Promise<readonly Locale[]> {
  const published = await Promise.all(
    i18nConfig.enabled.map(async (locale) =>
      (await publishedArticles(locale)).some((entry) => entry.id === `${id}/${locale}`)
        ? [locale]
        : [],
    ),
  );
  return published.flat();
}
