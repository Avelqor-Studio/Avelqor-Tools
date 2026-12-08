import { describe, expect, it } from "vitest";
import { AUTHOR } from "../../config/site";
import { getHub } from "../../tools/registry";
import type { CategoryId, ToolExample, ToolMeta } from "../../tools/types";
import { hubBreadcrumbs, toolBreadcrumbs } from "../breadcrumbs";
import { type ToolData, toolSchema } from "../content/schemas";
import { resolveToolData } from "../content/worked-example";
import {
  articlePageGraph,
  breadcrumbListNode,
  faqPageNode,
  hubPageGraph,
  type JsonLdGraph,
  organizationNode,
  personNode,
  profilePageGraph,
  serializeJsonLd,
  siteUrl,
  toolPageGraph,
  webApplicationNode,
  websiteNode,
} from ".";

const SITE = new URL("https://tools.avelqor.com");
const PERSON = { "@id": "https://tools.avelqor.com/who-built-this/#person" };
const ORGANIZATION = { "@id": "https://avelqor.com/#organization" };
// Who built this is published in English only.
const PAGES = new Map([["who-built-this" as const, new Set(["en" as const])]]);

const example: ToolExample = {
  compute: (inputs) => {
    const { amount } = inputs;
    if (typeof amount !== "number") throw new Error('example input "amount" must be a number');
    return { doubled: amount * 2 };
  },
};

function tool(category: CategoryId = "finance"): ToolMeta {
  return {
    id: "savings",
    category,
    release: 1,
    slugs: { en: "savings-calculator" },
    strings: [],
    related: [],
    nextStep: null,
    example,
    stateKeys: {},
    sensitiveKeys: [],
    schema: { howTo: false },
    privacy: "inputs",
    icon: "wrench",
    needs: { worker: false, wasm: [] },
  };
}

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

// The page copy as the route passes it: parsed, then filled by resolveToolData().
const data: ToolData = resolveToolData(
  tool(),
  toolSchema.parse({
    title: "Savings calculator",
    description: "x".repeat(120),
    h1: "Savings calculator",
    subtitle: "Shows the amount doubled.",
    primaryKeyword: "savings calculator",
    directAnswer: words(45),
    example: { amount: 1500 },
    workedExample: {
      inputs: [{ label: "Amount", value: "{{example.amount}}" }],
      results: [{ label: "Doubled", value: "{{result.doubled}}" }],
    },
    faq: [
      { q: "What does it do?", a: "{{example.amount}} becomes {{result.doubled}}." },
      { q: "Is 1 < 2 & 3 > 2?", a: "Yes: </script><!-- stays text -->." },
      { q: "Who wrote it?", a: `${AUTHOR}.` },
      { q: "Is it free?", a: "Yes." },
    ],
    updated: "2026-10-15",
  }),
  "en",
);

const crumbs = toolBreadcrumbs(tool(), data.h1, "en");
const PAGE = "https://tools.avelqor.com/savings-calculator/";

/** Every key anywhere in a JSON value, nested objects and arrays included. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([key, item]) => [key, ...keysOf(item)]);
  }
  return [];
}

describe("siteUrl", () => {
  it("accepts the public https origin", () => {
    expect(siteUrl(SITE)).toBe(SITE);
  });

  it.each([
    ["a missing site", undefined, /needs `site`/],
    ["http", new URL("http://tools.avelqor.com"), /must use https/],
    ["a pages.dev host", new URL("https://avelqor-tools.pages.dev"), /pages\.dev/],
    ["a preview pages.dev host", new URL("https://abc123.avelqor-tools.pages.dev"), /pages\.dev/],
    ["localhost", new URL("https://localhost:4321"), /local host/],
    ["127.0.0.1", new URL("https://127.0.0.1"), /local host/],
    ["a path", new URL("https://tools.avelqor.com/tools/"), /without a path/],
    ["a query", new URL("https://tools.avelqor.com/?a=1"), /without a path/],
  ])("throws on %s", (_, site, message) => {
    expect(() => siteUrl(site)).toThrow(message);
  });
});

describe("node builders", () => {
  it("builds the WebSite node, published by the organization", () => {
    expect(websiteNode(SITE, "en")).toEqual({
      "@type": "WebSite",
      "@id": "https://tools.avelqor.com/#website",
      name: "Avelqor Tools",
      url: "https://tools.avelqor.com/",
      inLanguage: "en",
      publisher: ORGANIZATION,
    });
  });

  it("builds the Organization node: the studio, with its mark and no sameAs", () => {
    expect(organizationNode(SITE)).toEqual({
      "@type": "Organization",
      ...ORGANIZATION,
      name: "Avelqor",
      url: "https://avelqor.com/",
      logo: {
        "@type": "ImageObject",
        url: "https://tools.avelqor.com/brand/logo-mark-light-128x128.webp",
        width: 128,
        height: 128,
      },
    });
    expect(organizationNode(SITE)).not.toHaveProperty("sameAs");
  });

  it("builds the Person node with the exact name and Who built this", () => {
    const node = personNode(SITE, "en", PAGES);
    expect(node).toEqual({
      "@type": "Person",
      ...PERSON,
      name: "Suliaman İbrahim",
      url: "https://tools.avelqor.com/who-built-this/",
    });
    expect([...String(node["name"])].map((char) => char.codePointAt(0))).toContain(0x130);
    expect(String(node["name"]).normalize("NFC")).toBe("Suliaman \u0130brahim");
  });

  it("keeps one Person @id and the exact Latin-script name on Arabic pages", () => {
    expect(personNode(SITE, "ar", PAGES)).toEqual({
      "@type": "Person",
      ...PERSON,
      name: "Suliaman \u0130brahim",
      url: "https://tools.avelqor.com/who-built-this/",
    });
    expect(websiteNode(SITE, "ar")).toMatchObject({
      "@id": "https://tools.avelqor.com/#website",
      url: "https://tools.avelqor.com/ar/",
      inLanguage: "ar",
      publisher: ORGANIZATION,
    });
  });

  it("links the Person to Who built this where it is published, like the byline", () => {
    const url = (locale: "en" | "ar", pages: Parameters<typeof personNode>[2]) =>
      personNode(SITE, locale, pages)["url"];
    expect(url("en", PAGES)).toBe("https://tools.avelqor.com/who-built-this/");
    expect(url("ar", PAGES)).toBe("https://tools.avelqor.com/who-built-this/");
    const both = new Map([["who-built-this" as const, new Set(["en", "ar"] as const)]]);
    expect(url("ar", both)).toBe("https://tools.avelqor.com/ar/who-built-this/");
    expect(url("en", both)).toBe("https://tools.avelqor.com/who-built-this/");
    expect(personNode(SITE, "ar", both)["@id"]).toBe(PERSON["@id"]);
  });

  it("builds the WebApplication node: the person authors, the organization publishes", () => {
    expect(webApplicationNode(tool(), data, SITE, "en")).toEqual({
      "@type": "WebApplication",
      "@id": `${PAGE}#app`,
      name: "Savings calculator",
      url: PAGE,
      description: "x".repeat(120),
      applicationCategory: "FinanceApplication",
      operatingSystem: "Any (web browser)",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      inLanguage: "en",
      dateModified: "2026-10-15",
      isPartOf: { "@id": "https://tools.avelqor.com/#website" },
      author: PERSON,
      publisher: ORGANIZATION,
    });
  });

  it.each([
    ["finance", "FinanceApplication"],
    ["business", "BusinessApplication"],
    ["image", "MultimediaApplication"],
    ["qr", "UtilitiesApplication"],
    ["developer", "DeveloperApplication"],
    ["text", "UtilitiesApplication"],
    ["pdf", "UtilitiesApplication"],
    ["time", "UtilitiesApplication"],
    ["school", "EducationalApplication"],
  ] as const)("maps the %s hub to %s", (category, expected) => {
    expect(webApplicationNode(tool(category), data, SITE, "en")["applicationCategory"]).toBe(
      expected,
    );
  });

  it("builds the BreadcrumbList from toolBreadcrumbs() with absolute URLs", () => {
    expect(breadcrumbListNode(crumbs, SITE)).toEqual({
      "@type": "BreadcrumbList",
      "@id": `${PAGE}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://tools.avelqor.com/" },
        {
          "@type": "ListItem",
          position: 2,
          name: "Finance",
          item: "https://tools.avelqor.com/finance/",
        },
        { "@type": "ListItem", position: 3, name: "Savings calculator", item: PAGE },
      ],
    });
    expect(() => breadcrumbListNode([], SITE)).toThrow(/at least one crumb/);
  });

  it("builds the FAQPage from the filled copy, unchanged", () => {
    expect(faqPageNode(data.faq, PAGE)).toEqual({
      "@type": "FAQPage",
      "@id": `${PAGE}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "What does it do?",
          acceptedAnswer: { "@type": "Answer", text: "1,500 becomes 3,000." },
        },
        {
          "@type": "Question",
          name: "Is 1 < 2 & 3 > 2?",
          acceptedAnswer: { "@type": "Answer", text: "Yes: </script><!-- stays text -->." },
        },
        {
          "@type": "Question",
          name: "Who wrote it?",
          acceptedAnswer: { "@type": "Answer", text: "Suliaman İbrahim." },
        },
        {
          "@type": "Question",
          name: "Is it free?",
          acceptedAnswer: { "@type": "Answer", text: "Yes." },
        },
      ],
    });
  });
});

describe("toolPageGraph", () => {
  const graph = (faqVisible: boolean) =>
    toolPageGraph({
      tool: tool(),
      data,
      crumbs,
      locale: "en",
      site: SITE,
      pages: PAGES,
      faqVisible,
    });

  it("puts the site, organization, person, tool, breadcrumb and visible FAQ in one graph", () => {
    expect(graph(true)).toEqual({
      "@context": "https://schema.org",
      "@graph": [
        websiteNode(SITE, "en"),
        organizationNode(SITE),
        personNode(SITE, "en", PAGES),
        webApplicationNode(tool(), data, SITE, "en"),
        breadcrumbListNode(crumbs, SITE),
        faqPageNode(data.faq, PAGE),
      ],
    });
  });

  it("leaves FAQPage out when the FAQ is not on the page", () => {
    expect(graph(false)["@graph"].map((node) => node["@type"])).toEqual([
      "WebSite",
      "Organization",
      "Person",
      "WebApplication",
      "BreadcrumbList",
    ]);
  });

  it("has exactly one Person, the author, and one Organization, the publisher of every node", () => {
    const nodes = graph(true)["@graph"];
    expect(nodes.filter((node) => node["@type"] === "Person")).toHaveLength(1);
    expect(nodes.filter((node) => node["@type"] === "Organization")).toHaveLength(1);
    expect(nodes.flatMap((node) => [node["author"]]).filter(Boolean)).toEqual([PERSON]);
    expect(nodes.flatMap((node) => [node["publisher"]]).filter(Boolean)).toEqual([
      ORGANIZATION,
      ORGANIZATION,
    ]);
  });

  it("has one Organization and only Organization publishers on every kind of page", () => {
    const article = articlePageGraph({
      headline: "A",
      description: "B",
      path: "/blog/a/",
      published: new Date("2026-11-01"),
      updated: new Date("2026-11-02"),
      locale: "en",
      site: SITE,
      pages: PAGES,
      crumbs,
    });
    const graphs = [
      graph(true),
      hubPageGraph({ crumbs: null, locale: "en", site: SITE, pages: PAGES }),
      profilePageGraph({ site: SITE, locale: "en", pages: PAGES }),
      article,
    ];
    for (const { "@graph": nodes } of graphs) {
      expect(nodes.filter((node) => node["@type"] === "Organization")).toHaveLength(1);
      for (const node of nodes.filter((node) => "publisher" in node))
        expect(node["publisher"]).toEqual(ORGANIZATION);
    }
  });

  it("has every property Google requires for each node", () => {
    const nodes = Object.fromEntries(graph(true)["@graph"].map((node) => [node["@type"], node]));
    expect(nodes["WebSite"]).toMatchObject({ name: expect.any(String), url: expect.any(String) });
    expect(nodes["WebApplication"]).toMatchObject({
      name: expect.any(String),
      offers: { price: expect.any(String) },
    });
    const items = nodes["BreadcrumbList"]?.["itemListElement"] as object[];
    for (const item of items) {
      expect(item).toMatchObject({
        position: expect.any(Number),
        name: expect.any(String),
        item: expect.any(String),
      });
    }
    const questions = nodes["FAQPage"]?.["mainEntity"] as object[];
    expect(questions.length).toBeGreaterThan(0);
    for (const question of questions) {
      expect(question).toMatchObject({
        name: expect.any(String),
        acceptedAnswer: { text: expect.any(String) },
      });
    }
  });

  // A missing rating is accepted; it is never filled with invented data.
  it.each([true, false])("has no rating or review anywhere (FAQ visible: %s)", (faqVisible) => {
    const forbidden = ["aggregateRating", "review", "ratingValue", "ratingCount"];
    expect(keysOf(graph(faqVisible)).filter((key) => forbidden.includes(key))).toEqual([]);
  });

  it("uses only https://tools.avelqor.com URLs, besides the Organization's avelqor.com ones", () => {
    const urls = JSON.stringify(graph(true)).match(/[a-z]+:\/\/[^"]*/g) ?? [];
    expect(urls.length).toBeGreaterThan(0);
    const site = urls.filter((url) => url !== "https://schema.org");
    expect(site.length).toBeGreaterThan(0);
    const studio = site.filter((url) => !url.startsWith("https://tools.avelqor.com/"));
    // Only the Organization: its @id, its url, and the publisher references to it.
    expect(new Set(studio)).toEqual(
      new Set(["https://avelqor.com/#organization", "https://avelqor.com/"]),
    );
  });
});

describe("hubPageGraph", () => {
  const hubCrumbs = hubBreadcrumbs(getHub("image"), "en");

  it("puts the site, person and the visible trail in one graph", () => {
    expect(hubPageGraph({ crumbs: hubCrumbs, locale: "en", site: SITE, pages: PAGES })).toEqual({
      "@context": "https://schema.org",
      "@graph": [
        websiteNode(SITE, "en"),
        organizationNode(SITE),
        personNode(SITE, "en", PAGES),
        breadcrumbListNode(hubCrumbs, SITE),
      ],
    });
  });

  it("leaves BreadcrumbList out when no trail is shown", () => {
    const graph = hubPageGraph({ crumbs: null, locale: "en", site: SITE, pages: PAGES });
    expect(graph["@graph"].map((node) => node["@type"])).toEqual([
      "WebSite",
      "Organization",
      "Person",
    ]);
  });

  it("has no CollectionPage, ItemList, rating or review", () => {
    const graph = hubPageGraph({ crumbs: hubCrumbs, locale: "en", site: SITE, pages: PAGES });
    const types = JSON.stringify(graph).match(/"@type":"[^"]+"/g) ?? [];
    expect(types.filter((type) => /CollectionPage|"ItemList"/.test(type))).toEqual([]);
    const forbidden = ["aggregateRating", "review", "ratingValue", "ratingCount"];
    expect(keysOf(graph).filter((key) => forbidden.includes(key))).toEqual([]);
  });
});

describe("serializeJsonLd", () => {
  const nasty: JsonLdGraph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Thing",
        name: "</script><script>alert(1)</script>",
        description: "<!-- a & b --> \u2028 \u2029 </SCRIPT",
        author: AUTHOR,
      },
    ],
  };

  it("escapes <, >, &, U+2028 and U+2029", () => {
    const json = serializeJsonLd(nasty);
    expect(json).not.toMatch(/[<>&\u2028\u2029]/);
    expect(json).toContain("\\u003c/script\\u003e");
    expect(json).toContain("\\u003c!-- a \\u0026 b --\\u003e \\u2028 \\u2029");
    expect(json.toLowerCase()).not.toContain("</script");
    expect(json).not.toContain("<!--");
    expect(json).not.toContain("-->");
  });

  it("round-trips through JSON.parse unchanged, the name included", () => {
    const parsed = JSON.parse(serializeJsonLd(nasty));
    expect(parsed).toEqual(nasty);
    expect(parsed["@graph"][0].author).toBe("Suliaman İbrahim");
    expect(serializeJsonLd(nasty)).toContain("Suliaman İbrahim");
  });

  it("round-trips a tool page graph", () => {
    const page = toolPageGraph({
      tool: tool(),
      data,
      crumbs,
      locale: "en",
      site: SITE,
      pages: PAGES,
      faqVisible: true,
    });
    expect(JSON.parse(serializeJsonLd(page))).toEqual(page);
  });

  // Every bidi control the page text may carry: LRM, RLM, ALM, U+202A–U+202E, U+2066–U+2069.
  const BIDI = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/u;

  it("strips bidi controls from every JSON-LD string, as in an isolated Arabic amount", () => {
    // How the Arabic loan page's FAQ answer reads: the figure isolated (FSI…PDI) and formatted
    // with RLMs by Intl for ar-SA, an LRM before a Latin term.
    const amount = "\u2068\u200F20,000.00 ر.س.\u200F\u2069";
    const graph: JsonLdGraph = {
      "@context": "https://schema.org",
      "@graph": [
        faqPageNode(
          [
            {
              q: "كم القسط؟ \u2067\u202Bنص\u202C\u2069",
              a: `يبلغ القرض ${amount} و\u200EAPR\u200E \u061C١ \u202A\u202D\u202Ex\u202C\u2066y\u2069`,
            },
          ],
          `${SITE.href}ar/loan-calculator/`,
        ),
      ],
    };
    const json = serializeJsonLd(graph);
    expect(json).not.toMatch(BIDI);
    const answer = JSON.parse(json)["@graph"][0].mainEntity[0];
    expect(answer.acceptedAnswer.text).toBe("يبلغ القرض 20,000.00 ر.س. وAPR ١ xy");
    expect(answer.name).toBe("كم القسط؟ نص");
  });

  it("leaves English JSON-LD byte for byte as before the bidi stripping", () => {
    const page = toolPageGraph({
      tool: tool(),
      data,
      crumbs,
      locale: "en",
      site: SITE,
      pages: PAGES,
      faqVisible: true,
    });
    const before = JSON.stringify(page).replace(
      /[<>&\u2028\u2029]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
    expect(serializeJsonLd(page)).toBe(before);
    expect(serializeJsonLd(nasty)).toBe(
      JSON.stringify(nasty).replace(
        /[<>&\u2028\u2029]/g,
        (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
      ),
    );
  });
});
