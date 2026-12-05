import { describe, expect, it } from "vitest";
import { languageLinksForPaths } from "../../i18n";
import { articlePaths, sectionPaths, slugPaths, textPagePaths } from "./alternates";

const homes = { en: "", ar: "" };

describe("page counterparts for the language switcher", () => {
  it("tools and hubs follow their reviewed slugs", () => {
    expect(slugPaths({ en: "exif-remover" })).toEqual({ en: "/exif-remover/" });
    expect(slugPaths({ en: "image", ar: "image" })).toEqual({ en: "/image/", ar: "/ar/image/" });
  });

  it("text pages, sections and articles cover only their published locales", () => {
    expect(textPagePaths("about", ["en"])).toEqual({ en: "/about/" });
    expect(textPagePaths("about", new Set(["en", "ar"] as const))).toEqual({
      en: "/about/",
      ar: "/ar/about/",
    });
    expect(sectionPaths("tools", ["en", "ar"])).toEqual({ en: "/tools/", ar: "/ar/tools/" });
    expect(articlePaths("photo-metadata", ["en", "ar"])).toEqual({
      en: "/blog/photo-metadata/",
      ar: "/ar/blog/photo-metadata/",
    });
  });

  it("a missing counterpart falls back to the locale home", () => {
    const links = languageLinksForPaths(articlePaths("photo-metadata", ["en"]), undefined, homes);
    expect(links.find((link) => link.locale === "ar")).toEqual({
      locale: "ar",
      href: "/ar/",
      translated: false,
    });
  });
});
