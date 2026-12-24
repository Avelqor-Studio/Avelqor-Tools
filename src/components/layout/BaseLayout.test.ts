import svelteRenderer from "@astrojs/svelte/server.js";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { localeHomes } from "../../i18n";
import { createSiteContext } from "../../lib/site";
import { demoSite } from "../../pages/dev/_tool-layout-demo";
import { registry } from "../../tools/registry";
import BaseLayout from "./BaseLayout.astro";

/**
 * The site context, explicit so the test never reads the generated content store. Arabic is built
 * from the real registry, so the reviewed-content check below runs against what production would link:
 * the live tools with reviewed Arabic content (the loan calculator and the Business tools),
 * named here by test-only text.
 */
const fixtureText = { h1: "Fixture", subtitle: "Fixture subtitle", primaryKeyword: "fixture" };
const ARABIC_TOOLS = [
  "loan-calculator",
  "profit-margin-calculator",
  "markup-calculator",
  "break-even-calculator",
  "compound-interest",
  "roi-calculator",
  "vat-calculator",
];
const site = (locale: "en" | "ar") =>
  locale === "ar"
    ? createSiteContext({
        locale,
        registry,
        texts: new Map(ARABIC_TOOLS.map((id) => [id, fixtureText])),
        pages: new Map([["licenses", new Set(["en" as const])]]),
        blog: false,
        homes: localeHomes,
      })
    : demoSite("en");

const SITE = "https://tools.avelqor.com";

/** The page shell rendered on the server, as the build renders it. */
async function render(
  locale?: "en" | "ar",
  props: Record<string, unknown> = {},
  path = "/exif-remover/",
): Promise<string> {
  const container = await AstroContainer.create({ astroConfig: { site: SITE } });
  // The header renders Svelte components (icons, tiles) as static HTML.
  container.addServerRenderer({ renderer: svelteRenderer, name: "@astrojs/svelte" });
  return container.renderToString(BaseLayout, {
    props: {
      title: "Fixture",
      description: "Fixture description",
      site: site(locale ?? "en"),
      ...(locale ? { locale } : {}),
      ...props,
    },
    request: new Request(new URL(path, SITE)),
    slots: { default: "<p>Fixture</p>" },
  });
}

describe("BaseLayout", () => {
  it("sets lang and dir in the server HTML for English, the default", async () => {
    const html = await render();
    expect(html).toMatch(/<html lang="en" dir="ltr"[\s>]/);
  });

  it("sets lang and dir in the server HTML for an Arabic page", async () => {
    const html = await render("ar");
    expect(html).toMatch(/<html lang="ar" dir="rtl"[\s>]/);
  });

  it("links no hub that has no reviewed Arabic content", async () => {
    const html = await render("ar");
    expect(html).toContain('href="/ar/finance/"');
    expect(html).toContain('href="/ar/business/"');
    expect(html).not.toMatch(/href="\/ar\/(image|qr|developer|text)\/"/);
    expect(html).not.toMatch(/href="\/(finance|business|image|qr|developer|text)\/"/);
  });

  it("links its own production URL as canonical, with Open Graph and a large card", async () => {
    const html = await render();
    expect(html).toContain(`<link rel="canonical" href="${SITE}/exif-remover/">`);
    expect(html).toContain(`<meta property="og:url" content="${SITE}/exif-remover/">`);
    expect(html).toContain('<meta property="og:title" content="Fixture">');
    expect(html).toContain('<meta property="og:description" content="Fixture description">');
    expect(html).toContain('<meta property="og:type" content="website">');
    // The one default social image, absolute, with its size, type and alt text.
    const image = `${SITE}/og/default-1200x630.png`;
    expect(html).toContain(`<meta property="og:image" content="${image}">`);
    expect(html).toContain('<meta property="og:image:type" content="image/png">');
    expect(html).toContain('<meta property="og:image:width" content="1200">');
    expect(html).toContain('<meta property="og:image:height" content="630">');
    expect(html).toContain('<meta property="og:image:alt" content="The Avelqor Tools logo">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain(`<meta name="twitter:image" content="${image}">`);
    expect(html).toContain('<meta name="twitter:image:alt" content="The Avelqor Tools logo">');
    expect(html).not.toContain('name="robots"');
  });

  it("lists hreflang only for a page with an indexable twin", async () => {
    // The language switcher may link the Arabic home (hreflang on its link), never an alternate.
    expect(await render("en", { paths: { en: "/exif-remover/" } })).not.toMatch(
      /<link rel="alternate"/,
    );
    // Arabic is indexed: its twin adds en, ar and x-default to the English page.
    const html = await render("en", {
      paths: { en: "/exif-remover/", ar: "/ar/exif-remover/" },
    });
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE}/exif-remover/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE}/ar/exif-remover/">`);
    expect(html).toContain(
      `<link rel="alternate" hreflang="x-default" href="${SITE}/exif-remover/">`,
    );
    // The switcher links the Arabic page.
    expect(html).toContain('href="/ar/exif-remover/"');
  });

  it("renders an Arabic page self-canonical with hreflang once Arabic is indexed", async () => {
    const html = await render(
      "ar",
      { paths: { en: "/exif-remover/", ar: "/ar/exif-remover/" } },
      "/ar/exif-remover/",
    );
    expect(html).not.toContain('<meta name="robots"');
    expect(html).toContain(`<link rel="canonical" href="${SITE}/ar/exif-remover/">`);
    expect(html).toContain(`<meta property="og:url" content="${SITE}/ar/exif-remover/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE}/ar/exif-remover/">`);
  });

  it("indexes the approved Arabic Business pages, with hreflang both ways", async () => {
    const paths = { en: "/business/", ar: "/ar/business/" };
    const arabic = await render("ar", { paths }, "/ar/business/");
    expect(arabic).not.toContain('<meta name="robots"');
    expect(arabic).toContain(`<link rel="canonical" href="${SITE}/ar/business/">`);
    expect(arabic).toContain(`<meta property="og:url" content="${SITE}/ar/business/">`);
    const english = await render("en", { paths }, "/business/");
    for (const html of [arabic, english]) {
      expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE}/business/">`);
      expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE}/ar/business/">`);
    }
  });

  it("marks a page that must not be indexed noindex, without canonical or og:url", async () => {
    const html = await render("en", { indexable: false }, "/404.html");
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain("og:url");
  });
});
