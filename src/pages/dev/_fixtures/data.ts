// Dev-only fixture data for the visual reference check and the page fixtures: labelled
// sample tools (0, 1, 3 and 12), unreviewed sample Arabic UI strings and a sample site context.
// Every sample tool is named "Sample tool" with a "Sample" label and links to a /dev/ path that
// does not exist; none is a real, planned or live tool. Imported only by the injected /dev/
// fixture routes (astro.config.mjs), so none of this reaches dist/.
import { type Locale, t, useSampleStrings } from "../../../i18n";
import type { CatalogTool } from "../../../lib/catalog";
import type { SiteContext, SitePageId } from "../../../lib/site";
import type { CategoryId } from "../../../tools/types";
import arSample from "./ui.ar.sample.json";

useSampleStrings("ar", arSample);

const FIXTURE_COUNTS = [0, 1, 3, 12] as const;

/** Category of each sample tool, in order: 12 tools, 3 in finance and image, so two hubs publish. */
const CATEGORY_ORDER: readonly CategoryId[] = [
  "image",
  "finance",
  "qr",
  "finance",
  "image",
  "business",
  "finance",
  "image",
  "developer",
  "qr",
  "text",
  "business",
];

const SAMPLE_TEXT: Readonly<Record<"en" | "ar", { name: string; summary: string }>> = {
  en: { name: "Sample tool", summary: "One line that says what this tool does." },
  ar: { name: "أداة نموذجية", summary: "سطر واحد يقول ما تفعله هذه الأداة." },
};

function sampleCatalog(count: number, locale: "en" | "ar"): CatalogTool[] {
  return CATEGORY_ORDER.slice(0, count).map((category, index) => ({
    id: `sample-tool-${index + 1}`,
    name: `${SAMPLE_TEXT[locale].name} ${index + 1}`,
    summary: SAMPLE_TEXT[locale].summary,
    category,
    categoryName: t(`hub.${category}`, {}, locale),
    path: `${locale === "ar" ? "/ar" : ""}/dev/sample-tool-${index + 1}/`,
    keywords: [],
    icon: "wrench",
    sample: true,
  }));
}

/** Hubs with three or more sample tools count as published. */
function sampleHubPaths(catalog: readonly CatalogTool[], locale: Locale) {
  const counts = new Map<CategoryId, number>();
  for (const tool of catalog) counts.set(tool.category, (counts.get(tool.category) ?? 0) + 1);
  return new Map(
    [...counts]
      .filter(([, count]) => count >= 3)
      .map(([id]) => [id, `${locale === "ar" ? "/ar" : ""}/dev/sample-hub-${id}/`] as const),
  );
}

const ALL_PAGES: readonly SitePageId[] = [
  "about",
  "who-built-this",
  "contact",
  "methodology",
  "privacy",
  "terms",
  "cookies",
  "licenses",
];

const LEGAL: ReadonlySet<SitePageId> = new Set(["privacy", "terms", "cookies", "licenses"]);

/**
 * A sample site context: the sample catalog, every text page and the blog shown as published (the
 * legal pages in English only, so Arabic pages show the "(English)" label), both locale homes.
 */
export function sampleSite(count: number, locale: "en" | "ar"): SiteContext {
  const catalog = sampleCatalog(count, locale);
  return {
    locale,
    catalog,
    hubPaths: sampleHubPaths(catalog, locale),
    pages: new Map(
      ALL_PAGES.map((id) => [id, new Set<Locale>(LEGAL.has(id) ? ["en"] : ["en", "ar"])]),
    ),
    blog: true,
    directory: true,
    homes: { en: "", ar: "" },
    sample: true,
  };
}

/** Parses `<locale>-<count>` (e.g. `ar-12`); defaults to English with 12 tools. */
export function parseVariant(variant: string | undefined): { locale: "en" | "ar"; count: number } {
  const [locale = "en", count = "12"] = (variant ?? "").split("-");
  return {
    locale: locale === "ar" ? "ar" : "en",
    count: (FIXTURE_COUNTS as readonly number[]).includes(Number(count)) ? Number(count) : 12,
  };
}

export const variantPaths = () =>
  ["en", "ar"].flatMap((locale) =>
    FIXTURE_COUNTS.map((count) => ({ params: { variant: `${locale}-${count}` } })),
  );

/** The year the fixtures show in the footer, so screenshots stay comparable. */
export const FIXTURE_YEAR = 2026;
