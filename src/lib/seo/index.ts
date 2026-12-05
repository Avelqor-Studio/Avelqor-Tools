// sitemap.xml and robots.txt bodies. The endpoints in src/pages/ collect the
// paths from the same route builders that create the pages, so the sitemap lists exactly the built
// indexable pages: drafts, dev fixtures, unpublished locales and the 404 are never in it.

/** The path of the sitemap, also named in robots.txt. */
export const SITEMAP_PATH = "/sitemap.xml";

const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

/** A page path, or a path with the date its content last changed (the `updated` field). */
export type SitemapEntry = string | { readonly path: string; readonly updated?: Date | undefined };

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/**
 * A sitemap of root-relative page paths, absolute against `site`, sorted and unique. Paths must
 * be page paths with the trailing slash; anything else throws, which fails the build.
 * An entry with `updated` gets `<lastmod>YYYY-MM-DD</lastmod>` (a calendar date at midnight UTC);
 * one without gets none. A path listed twice keeps the latest date.
 */
export function sitemapXml(entries: Iterable<SitemapEntry>, site: URL | string): string {
  const lastmods = new Map<string, string | undefined>();
  for (const entry of entries) {
    const { path, updated } =
      typeof entry === "string" ? { path: entry, updated: undefined } : entry;
    if (!path.startsWith("/") || !path.endsWith("/") || path.includes("//"))
      throw new Error(`Sitemap path "${path}" is not a root-relative page path`);
    const date = updated === undefined ? undefined : isoDate(updated);
    const known = lastmods.get(path);
    lastmods.set(path, known === undefined || (date !== undefined && date > known) ? date : known);
  }
  const urls = [...lastmods.keys()].toSorted().map((path) => {
    const lastmod = lastmods.get(path);
    return `  <url><loc>${escapeXml(new URL(path, site).href)}</loc>${
      lastmod === undefined ? "" : `<lastmod>${lastmod}</lastmod>`
    }</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

/** The `<loc>` URLs of a sitemap, in document order. */
export function sitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url = ""]) =>
    url
      .replaceAll("&apos;", "'")
      .replaceAll("&quot;", '"')
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&"),
  );
}

/** The `<lastmod>` of each `<loc>` URL of a sitemap; URLs without one are absent from the map. */
export function sitemapLastmods(xml: string): Map<string, string> {
  const lastmods = new Map<string, string>();
  for (const [, loc = "", lastmod] of xml.matchAll(
    /<loc>([^<]*)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?/g,
  )) {
    if (lastmod !== undefined) lastmods.set(sitemapUrls(`<loc>${loc}</loc>`)[0] ?? loc, lastmod);
  }
  return lastmods;
}

/** Crawlers that fetch pages to answer a search or a user's request. */
const SEARCH_AGENTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Perplexity-User",
  "Claude-SearchBot",
  "Claude-User",
] as const;

/** Crawlers that fetch pages for model training or grounding. */
const TRAINING_AGENTS = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"] as const;

/**
 * robots.txt: every crawler may crawl everything, and the search and training crawlers are named explicitly, and the
 * sitemap is listed. The pages.dev hosts stay out of search through their `X-Robots-Tag: noindex` header
 * (scripts/headers.ts), which crawlers can only read because robots.txt allows the fetch.
 */
export function robotsTxt(site: URL | string): string {
  const groups = [...SEARCH_AGENTS, ...TRAINING_AGENTS, "*"].map(
    (agent) => `User-agent: ${agent}\nAllow: /\n`,
  );
  return [...groups, `Sitemap: ${new URL(SITEMAP_PATH, site).href}`, ""].join("\n");
}
