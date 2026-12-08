// Structured data: the JSON-LD graph of a page, built at build time from the
// same data the page renders. Never ratings or reviews. The author is the Person; the publisher is
// the Avelqor studio Organization. JsonLd.astro serializes it with
// serializeJsonLd().
import { AUTHOR, STUDIO_URL } from "../../config/site";
import { i18nConfig, type Locale, localizedPath, t } from "../../i18n";
import type { CategoryId, ToolMeta } from "../../tools/types";
import type { Crumb } from "../breadcrumbs";
import type { ToolData } from "../content/schemas";
import { authorLink, type SiteContext } from "../site";

type JsonValue = string | number | boolean | readonly JsonValue[] | JsonObject;
type JsonObject = { readonly [key: string]: JsonValue };

export type JsonLdNode = JsonObject & { readonly "@type": string };

export interface JsonLdGraph {
  readonly "@context": "https://schema.org";
  readonly "@graph": readonly JsonLdNode[];
}

// Google's documented SoftwareApplication categories, one per hub.
const APPLICATION_CATEGORY: Readonly<Record<CategoryId, string>> = {
  finance: "FinanceApplication",
  business: "BusinessApplication",
  image: "MultimediaApplication",
  qr: "UtilitiesApplication",
  developer: "DeveloperApplication",
  text: "UtilitiesApplication",
  pdf: "UtilitiesApplication",
  time: "UtilitiesApplication",
  school: "EducationalApplication",
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The site origin for absolute URLs: `Astro.site`, from astro.config.mjs. Throws on anything that
 * is not a public https origin, so no JSON-LD URL ever names a preview or local host.
 */
export function siteUrl(site: URL | undefined): URL {
  if (site === undefined) throw new Error("JSON-LD needs `site` in astro.config.mjs");
  const { hostname, protocol, pathname, search, hash } = site;
  if (protocol !== "https:") throw new Error(`JSON-LD site must use https: ${site.href}`);
  if (LOCAL_HOSTS.has(hostname) || hostname.endsWith(".localhost")) {
    throw new Error(`JSON-LD site must not be a local host: ${site.href}`);
  }
  if (hostname === "pages.dev" || hostname.endsWith(".pages.dev")) {
    throw new Error(`JSON-LD site must not be a pages.dev host: ${site.href}`);
  }
  if (pathname !== "/" || search !== "" || hash !== "") {
    throw new Error(`JSON-LD site must be an origin without a path: ${site.href}`);
  }
  return site;
}

const absolute = (path: string, site: URL): string => new URL(path, site).href;

const ref = (id: string): JsonObject => ({ "@id": id });

const websiteId = (site: URL): string => absolute("/#website", site);

const personId = (site: URL): string => absolute("/who-built-this/#person", site);

/** The studio's `@id`: the studio site is a different host from `site`. */
const ORGANIZATION_ID = `${STUDIO_URL}/#organization`;

/** The studio's mark, a square WebP of at least 112 px from the brand kit (public/brand/). */
const ORGANIZATION_LOGO = "/brand/logo-mark-light-128x128.webp";

const toolUrl = (tool: Pick<ToolMeta, "slugs">, site: URL, locale: Locale): string =>
  absolute(localizedPath(tool.slugs, locale), site);

/** The site; "Avelqor Tools" appears only here. */
export function websiteNode(site: URL, locale: Locale): JsonLdNode {
  return {
    "@type": "WebSite",
    "@id": websiteId(site),
    name: t("site.name", {}, locale),
    url: absolute(localizedPath({ [locale]: "" }, locale), site),
    inLanguage: locale,
    publisher: ref(ORGANIZATION_ID),
  };
}

/** The publisher: the Avelqor studio. One node, the same on every page and locale. */
export function organizationNode(site: URL): JsonLdNode {
  return {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: "Avelqor",
    url: `${STUDIO_URL}/`,
    logo: {
      "@type": "ImageObject",
      url: absolute(ORGANIZATION_LOGO, site),
      width: 128,
      height: 128,
    },
  };
}

/** Locales each text page is published in (SiteContext.pages), for the Person url. */
export type PublishedPages = SiteContext["pages"];

/**
 * The author, linked to Who built this like the byline (authorLink): the page in
 * `locale` where it is published, else the default locale's, so the url never names an unbuilt
 * page.
 */
export function personNode(site: URL, locale: Locale, pages: PublishedPages): JsonLdNode {
  const fallback = i18nConfig.defaultLocale;
  const href =
    authorLink({ locale, pages })?.href ??
    localizedPath({ [fallback]: "who-built-this" }, fallback);
  return {
    "@type": "Person",
    "@id": personId(site),
    name: AUTHOR,
    url: absolute(href, site),
  };
}

/** The tool. No rating or review: a free tool has none, and none are invented. */
export function webApplicationNode(
  tool: Pick<ToolMeta, "category" | "slugs">,
  data: Pick<ToolData, "h1" | "description" | "updated">,
  site: URL,
  locale: Locale,
): JsonLdNode {
  const url = toolUrl(tool, site, locale);
  return {
    "@type": "WebApplication",
    "@id": `${url}#app`,
    name: data.h1,
    url,
    description: data.description,
    applicationCategory: APPLICATION_CATEGORY[tool.category],
    operatingSystem: "Any (web browser)",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    inLanguage: locale,
    // The byline's `<time datetime>`: `updated` is a calendar date at midnight UTC.
    dateModified: data.updated.toISOString().slice(0, 10),
    isPartOf: ref(websiteId(site)),
    author: ref(personId(site)),
    publisher: ref(ORGANIZATION_ID),
  };
}

/** The visible trail: `crumbs` is the toolBreadcrumbs() result Breadcrumbs.astro renders. */
export function breadcrumbListNode(crumbs: readonly Crumb[], site: URL): JsonLdNode {
  const page = crumbs.at(-1);
  if (page === undefined) throw new Error("BreadcrumbList needs at least one crumb");
  return {
    "@type": "BreadcrumbList",
    "@id": `${absolute(page.path, site)}#breadcrumb`,
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absolute(crumb.path, site),
    })),
  };
}

/** The visible FAQ: `faq` is the resolveToolData() copy that Faq.astro renders, unchanged. */
export function faqPageNode(faq: ToolData["faq"], pageUrl: string): JsonLdNode {
  return {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: faq.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}

interface ToolPage {
  readonly tool: Pick<ToolMeta, "category" | "slugs">;
  /** The page copy filled by resolveToolData(). */
  readonly data: Pick<ToolData, "h1" | "description" | "updated" | "faq">;
  /** The toolBreadcrumbs() result the page renders. */
  readonly crumbs: readonly Crumb[];
  readonly locale: Locale;
  readonly site: URL;
  readonly pages: PublishedPages;
  /** Whether the FAQ section is on the page: FAQPage only describes a visible FAQ. */
  readonly faqVisible: boolean;
}

/** The graph of a tool page: site, publisher, person, tool, breadcrumb and, when shown, the FAQ. */
export function toolPageGraph({
  tool,
  data,
  crumbs,
  locale,
  site,
  pages,
  faqVisible,
}: ToolPage): JsonLdGraph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      websiteNode(site, locale),
      organizationNode(site),
      personNode(site, locale, pages),
      webApplicationNode(tool, data, site, locale),
      breadcrumbListNode(crumbs, site),
      ...(faqVisible ? [faqPageNode(data.faq, toolUrl(tool, site, locale))] : []),
    ],
  };
}

interface HubPage {
  /** The hubBreadcrumbs() result the page renders, or null when it shows no trail. */
  readonly crumbs: readonly Crumb[] | null;
  readonly locale: Locale;
  readonly site: URL;
  readonly pages: PublishedPages;
}

/**
 * The graph of a hub page: site, publisher, person and, when the trail is shown, the breadcrumb. No
 * CollectionPage or ItemList.
 */
export function hubPageGraph({ crumbs, locale, site, pages }: HubPage): JsonLdGraph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      websiteNode(site, locale),
      organizationNode(site),
      personNode(site, locale, pages),
      ...(crumbs ? [breadcrumbListNode(crumbs, site)] : []),
    ],
  };
}

/**
 * The graph of Who built this: a ProfilePage whose mainEntity is the one
 * Person node, the same `@id`, name and url as every byline and article author.
 */
export function profilePageGraph({
  site,
  locale,
  pages,
}: {
  site: URL;
  locale: Locale;
  pages: PublishedPages;
}): JsonLdGraph {
  const person = personNode(site, locale, pages);
  return {
    "@context": "https://schema.org",
    "@graph": [
      websiteNode(site, locale),
      organizationNode(site),
      person,
      {
        "@type": "ProfilePage",
        "@id": `${person["url"] as string}#profile`,
        url: person["url"] as string,
        inLanguage: locale,
        isPartOf: ref(websiteId(site)),
        mainEntity: ref(personId(site)),
      },
    ],
  };
}

interface ArticlePage {
  readonly headline: string;
  readonly description: string;
  readonly path: string;
  readonly published: Date;
  readonly updated: Date;
  readonly locale: Locale;
  readonly site: URL;
  readonly pages: PublishedPages;
  readonly crumbs: readonly Crumb[];
}

/** The graph of an article: site, publisher, person, the BlogPosting and its breadcrumb. */
export function articlePageGraph({
  headline,
  description,
  path,
  published,
  updated,
  locale,
  site,
  pages,
  crumbs,
}: ArticlePage): JsonLdGraph {
  const url = absolute(path, site);
  return {
    "@context": "https://schema.org",
    "@graph": [
      websiteNode(site, locale),
      organizationNode(site),
      personNode(site, locale, pages),
      {
        "@type": "BlogPosting",
        "@id": `${url}#article`,
        headline,
        description,
        url,
        inLanguage: locale,
        datePublished: published.toISOString().slice(0, 10),
        dateModified: updated.toISOString().slice(0, 10),
        isPartOf: ref(websiteId(site)),
        author: ref(personId(site)),
        publisher: ref(ORGANIZATION_ID),
      },
      breadcrumbListNode(crumbs, site),
    ],
  };
}

/**
 * Invisible bidi controls: LRM, RLM, ALM, the embeddings and overrides U+202A–U+202E and the
 * isolates U+2066–U+2069. They order text on screen (the Arabic page isolates its figures), but in
 * structured data they are noise inside the values search engines read.
 */
const BIDI_CONTROLS = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;

/**
 * JSON for a `<script>` data block: every string loses its bidi controls (BIDI_CONTROLS), and
 * `<`, `>`, `&`, U+2028 and U+2029 become `\uXXXX` escapes, so the text can't close the element or
 * open a comment. JSON.parse gives back the same graph, less those controls. The visible page, its
 * `<title>` and meta tags keep them.
 */
export function serializeJsonLd(graph: JsonLdGraph): string {
  const json = JSON.stringify(graph, (_key, value: unknown) =>
    typeof value === "string" ? value.replace(BIDI_CONTROLS, "") : value,
  );
  return json.replace(
    /[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
