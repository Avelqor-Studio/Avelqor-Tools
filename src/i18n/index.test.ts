import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTHOR } from "../config/site";
import {
  alternates,
  alternatesForPaths,
  assertReviewedUi,
  browserLocale,
  contentFormatters,
  type Dictionaries,
  type I18nConfig,
  i18nConfig,
  inStringScope,
  isIndexableLocale,
  isIndexablePath,
  isolate,
  languageLinks,
  languageLinksForPaths,
  localeHomes,
  localeStrings,
  localizedPath,
  missingUiKeys,
  NOINDEX_PAGES,
  pagePaths,
  type Slugs,
  t,
  textDirection,
  toolFormatters,
  tParts,
  useSampleStrings,
} from "./index";
import age from "./ui.age.en.json";
import arClient from "./ui.ar.json";
import average from "./ui.average.en.json";
import barcode from "./ui.barcode.en.json";
import arBreakEven from "./ui.breakeven.ar.json";
import breakEven from "./ui.breakeven.en.json";
import daysBetween from "./ui.daysbetween.en.json";
import daysFromToday from "./ui.daysfromtoday.en.json";
import deferred from "./ui.deferred.en.json";
import dividend from "./ui.dividend.en.json";
import en from "./ui.en.json";
import gpa from "./ui.gpa.en.json";
import grade from "./ui.grade.en.json";
import inflation from "./ui.inflation.en.json";
import arMargin from "./ui.margin.ar.json";
import margin from "./ui.margin.en.json";
import numberWords from "./ui.numberwords.en.json";
import overtime from "./ui.overtime.en.json";
import arRoi from "./ui.roi.ar.json";
import roi from "./ui.roi.en.json";
import arServer from "./ui.server.ar.json";
import server from "./ui.server.en.json";
import takeHome from "./ui.takehome.en.json";
import takeHomeAu from "./ui.takehome-au.en.json";
import textCompare from "./ui.textcompare.en.json";
import timeCard from "./ui.timecard.en.json";
import arVat from "./ui.vat.ar.json";
import vat from "./ui.vat.en.json";
import wordCounter from "./ui.wordcounter.en.json";

/**
 * Every UI key: the shared dictionary, the deferred one, the server one, the
 * profit margin and markup pages' own, the inflation calculator's and the
 * break-even, ROI, VAT, UK and Australian take-home pay calculators'.
 */
const ALL_KEYS = [
  ...Object.keys(en),
  ...Object.keys(deferred),
  ...Object.keys(server),
  ...Object.keys(margin),
  ...Object.keys(inflation),
  ...Object.keys(breakEven),
  ...Object.keys(roi),
  ...Object.keys(vat),
  ...Object.keys(takeHome),
  ...Object.keys(takeHomeAu),
  ...Object.keys(timeCard),
  ...Object.keys(overtime),
  ...Object.keys(dividend),
  ...Object.keys(barcode),
  ...Object.keys(age),
  ...Object.keys(daysBetween),
  ...Object.keys(daysFromToday),
  ...Object.keys(wordCounter),
  ...Object.keys(textCompare),
  ...Object.keys(numberWords),
  ...Object.keys(grade),
  ...Object.keys(gpa),
  ...Object.keys(average),
];

/**
 * The keys with a reviewed Arabic string: the chrome and the loan calculator's, the
 * Business pages', the ROI and compound interest calculators'.
 */
const REVIEWED_AR = new Set(
  [arClient, arServer, arMargin, arBreakEven, arRoi, arVat].flatMap((file) => Object.keys(file)),
);

const SITE = "https://tools.avelqor.com";
const UI_EN: Dictionaries = { en };

// Arabic with reviewed content: the same English slug.
const home: Slugs = { en: "", ar: "" };
const qrBoth: Slugs = { en: "qr-code-generator", ar: "qr-code-generator" };
const qrEnOnly: Slugs = { en: "qr-code-generator" };

// The site's config with no locale kept out of search: what removing `ar` from `noindex` gives.
const indexed: I18nConfig = { ...i18nConfig, noindex: [] };
// A third enabled locale, to check that only enabled locales with reviewed content are listed.
const withEs: I18nConfig = { ...indexed, enabled: ["en", "ar", "es"] };

/** Characters of the Arabic-Indic (U+0660…) and extended Arabic-Indic (U+06F0…) digit sets. */
const NON_LATIN_DIGIT = /[\u0660-\u0669\u06f0-\u06f9]/;

describe("locale config", () => {
  it("enables English and Arabic, English as the default", () => {
    expect(i18nConfig.enabled).toEqual(["en", "ar"]);
    expect(i18nConfig.defaultLocale).toBe("en");
  });

  it("indexes Arabic now that its pages are approved, and keeps the switch", () => {
    expect(i18nConfig.noindex).toEqual([]);
    expect(isIndexableLocale("ar")).toBe(true);
    expect(isIndexableLocale("en")).toBe(true);
    expect(isIndexableLocale("ar", { ...i18nConfig, noindex: ["ar"] })).toBe(false);
  });

  it("indexes every approved Arabic page; only the Arabic VAT page may be held for review", () => {
    for (const page of NOINDEX_PAGES) expect(page).toBe("/ar/vat-calculator/");
    const approved = ["/ar/roi-calculator/", "/ar/compound-interest-calculator/"];
    for (const page of approved) expect(isIndexablePath(page)).toBe(true);
    const pages = ["/ar/business/", "/ar/profit-margin-calculator/", "/ar/markup-calculator/"];
    for (const page of [...pages, "/ar/break-even-calculator/", "/ar/", "/ar/loan-calculator/"])
      expect(isIndexablePath(page)).toBe(true);
    for (const page of ["/ar/finance/", "/roi-calculator/", "/compound-interest-calculator/"])
      expect(isIndexablePath(page)).toBe(true);
    // A held path covers what lies under it, and nothing beside it.
    const held = ["/ar/business/"];
    expect(isIndexablePath("/ar/business/", held)).toBe(false);
    expect(isIndexablePath("/ar/business/x/", held)).toBe(false);
    expect(isIndexablePath("/ar/business-x/", held)).toBe(true);
    expect(isIndexablePath("/business/", held)).toBe(true);
  });

  it("writes Arabic right to left and every other locale left to right", () => {
    expect(textDirection("ar")).toBe("rtl");
    for (const locale of i18nConfig.locales.filter((l) => l !== "ar"))
      expect(textDirection(locale)).toBe("ltr");
  });
});

describe("localizedPath", () => {
  it("puts the default locale at the root", () => {
    expect(localizedPath(home, "en")).toBe("/");
    expect(localizedPath(qrBoth, "en")).toBe("/qr-code-generator/");
  });

  it("puts Arabic under /ar/ with the English slug", () => {
    expect(localizedPath(home, "ar")).toBe("/ar/");
    expect(localizedPath(qrBoth, "ar")).toBe("/ar/qr-code-generator/");
  });

  it("rejects a translated slug", () => {
    expect(() => localizedPath({ en: "qr-code-generator", ar: "mowalled-qr" }, "ar")).toThrow(
      /differs from the "en" slug "qr-code-generator"/,
    );
  });

  it("rejects disabled locales, missing slugs and malformed slugs", () => {
    expect(() => localizedPath({ en: "a", es: "a" }, "es")).toThrow(/not enabled/);
    expect(() => localizedPath(qrEnOnly, "ar")).toThrow(/No "ar" slug/);
    expect(() => localizedPath({ en: "QR_Code" }, "en")).toThrow(/kebab-case/);
    expect(() => localizedPath({ en: "tools/qr" }, "en")).toThrow(/kebab-case/);
  });
});

describe("alternates", () => {
  it("lists every reviewed locale, itself included, plus x-default", () => {
    expect(alternates(qrBoth, SITE, indexed)).toEqual([
      { hreflang: "en", href: "https://tools.avelqor.com/qr-code-generator/" },
      { hreflang: "ar", href: "https://tools.avelqor.com/ar/qr-code-generator/" },
      { hreflang: "x-default", href: "https://tools.avelqor.com/qr-code-generator/" },
    ]);
  });

  it("handles locale homes", () => {
    expect(alternates(home, SITE, indexed)).toEqual([
      { hreflang: "en", href: "https://tools.avelqor.com/" },
      { hreflang: "ar", href: "https://tools.avelqor.com/ar/" },
      { hreflang: "x-default", href: "https://tools.avelqor.com/" },
    ]);
  });

  it("returns nothing when only one locale has reviewed content", () => {
    expect(alternates(qrEnOnly, SITE)).toEqual([]);
    expect(alternates(qrEnOnly, SITE, withEs)).toEqual([]);
  });

  it("leaves out locales that are not enabled or not reviewed", () => {
    const slugs: Slugs = { ...qrBoth, de: "qr-code-generator" };
    expect(alternates(slugs, SITE, withEs).map((a) => a.hreflang)).toEqual([
      "en",
      "ar",
      "x-default",
    ]);
  });
});

describe("hreflang for a noindex locale", () => {
  it("lists none on either side while the locale is noindex, and both once it is removed", () => {
    const held: I18nConfig = { ...i18nConfig, noindex: ["ar"] };
    expect(alternates(qrBoth, SITE, held)).toEqual([]);
    expect(alternates(home, SITE, held)).toEqual([]);
    expect(alternatesForPaths({ en: "/blog/a/", ar: "/ar/blog/a/" }, SITE, held)).toEqual([]);
    // Arabic is indexed: the site's config lists both.
    expect(alternates(qrBoth, SITE).map((a) => a.hreflang)).toEqual(["en", "ar", "x-default"]);
  });

  it("leaves out only the noindex locale when two others remain", () => {
    const config: I18nConfig = { ...withEs, noindex: ["ar"] };
    const slugs: Slugs = { ...qrBoth, es: "qr-code-generator" };
    expect(alternates(slugs, SITE, config).map((a) => a.hreflang)).toEqual([
      "en",
      "es",
      "x-default",
    ]);
  });

  it("leaves out a held-back page on both sides, its locale's other pages unchanged", () => {
    const held = ["/ar/qr-code-generator/"];
    expect(alternates(qrBoth, SITE, indexed, held)).toEqual([]);
    expect(
      alternatesForPaths(
        { en: "/qr-code-generator/", ar: "/ar/qr-code-generator/" },
        SITE,
        indexed,
        held,
      ),
    ).toEqual([]);
    expect(alternates(home, SITE, indexed, held).map((a) => a.hreflang)).toEqual([
      "en",
      "ar",
      "x-default",
    ]);
  });

  it("keeps the language switcher's link to the noindex locale", () => {
    expect(languageLinks(qrBoth).map((link) => link.locale)).toEqual(["en", "ar"]);
  });
});

describe("alternatesForPaths", () => {
  it("lists every published path, itself included, plus x-default to English", () => {
    expect(alternatesForPaths({ en: "/blog/a/", ar: "/ar/blog/a/" }, SITE, indexed)).toEqual([
      { hreflang: "en", href: "https://tools.avelqor.com/blog/a/" },
      { hreflang: "ar", href: "https://tools.avelqor.com/ar/blog/a/" },
      { hreflang: "x-default", href: "https://tools.avelqor.com/blog/a/" },
    ]);
  });

  it("returns nothing for a page in one locale or without an English version", () => {
    expect(alternatesForPaths({ en: "/tools/" }, SITE)).toEqual([]);
    expect(alternatesForPaths({}, SITE)).toEqual([]);
    expect(alternatesForPaths({ ar: "/ar/x/", es: "/es/x/" }, SITE, withEs)).toEqual([]);
  });

  it("leaves out locales that are not enabled", () => {
    const paths = { en: "/x/", ar: "/ar/x/", de: "/de/x/" };
    expect(alternatesForPaths(paths, SITE, indexed).map((a) => a.hreflang)).toEqual([
      "en",
      "ar",
      "x-default",
    ]);
  });
});

describe("languageLinks", () => {
  it("links to the reviewed page in each locale", () => {
    expect(languageLinks(qrBoth)).toEqual([
      { locale: "en", href: "/qr-code-generator/", translated: true },
      { locale: "ar", href: "/ar/qr-code-generator/", translated: true },
    ]);
  });

  it("falls back to a reviewed locale home, and leaves out a locale without one", () => {
    expect(localeHomes).toEqual({ en: "", ar: "" });
    expect(languageLinks(qrEnOnly, i18nConfig, { en: "" })).toEqual([
      { locale: "en", href: "/qr-code-generator/", translated: true },
    ]);
    expect(languageLinks(qrEnOnly)).toEqual([
      { locale: "en", href: "/qr-code-generator/", translated: true },
      { locale: "ar", href: "/ar/", translated: false },
    ]);
  });
});

describe("languageLinksForPaths (nested pages)", () => {
  const article = { en: "/blog/photo-metadata/", ar: "/ar/blog/photo-metadata/" };

  it("links a published nested counterpart", () => {
    expect(languageLinksForPaths(article)).toEqual([
      { locale: "en", href: "/blog/photo-metadata/", translated: true },
      { locale: "ar", href: "/ar/blog/photo-metadata/", translated: true },
    ]);
  });

  it("falls back to the locale home for a missing or draft counterpart, else no link", () => {
    const enOnly = { en: "/blog/photo-metadata/" };
    expect(languageLinksForPaths(enOnly, i18nConfig, home)).toEqual([
      { locale: "en", href: "/blog/photo-metadata/", translated: true },
      { locale: "ar", href: "/ar/", translated: false },
    ]);
    expect(languageLinksForPaths(enOnly, i18nConfig, { en: "" })).toEqual([
      { locale: "en", href: "/blog/photo-metadata/", translated: true },
    ]);
  });

  it("rejects a path outside its locale", () => {
    expect(() => languageLinksForPaths({ ar: "/blog/x/" })).toThrow(/not a page path in "ar"/);
    expect(() => languageLinksForPaths({ en: "/ar/blog/x/" })).toThrow(/not a page path in "en"/);
    expect(() => languageLinksForPaths({ en: "/blog/x" })).toThrow(/not a page path/);
  });

  it("pagePaths keeps the slug rules", () => {
    expect(pagePaths(qrBoth)).toEqual({
      en: "/qr-code-generator/",
      ar: "/ar/qr-code-generator/",
    });
    expect(() => pagePaths({ en: "a", ar: "b" })).toThrow(/differs from the "en" slug/);
  });
});

describe("missingUiKeys", () => {
  it("is empty for English, the complete dictionary", () => {
    expect(missingUiKeys("en")).toEqual([]);
  });

  it("lists every key Arabic has no reviewed string for, deferred ones included", () => {
    const unreviewed = ALL_KEYS.filter((key) => !REVIEWED_AR.has(key));
    expect(missingUiKeys("ar").toSorted()).toEqual(unreviewed.toSorted());
    expect(missingUiKeys("ar")).toContain("qr.logo.added");
  });

  it("lists only the keys a partial dictionary lacks", () => {
    const [first, ...rest] = ALL_KEYS;
    if (first === undefined) throw new Error("ui.en.json is empty");
    const ar = Object.fromEntries(rest.map((key) => [key, "x"]));
    expect(missingUiKeys("ar", { en, ar })).toEqual([first]);
  });
});

describe("deferred UI strings", () => {
  it("are not in the shared dictionary, and resolve once their chunk registered them", async () => {
    expect(Object.keys(en).some((key) => key in deferred)).toBe(false);
    await import("./deferred");
    expect(t("qr.logo.added")).toBe(deferred["qr.logo.added"]);
  });

  it("show their key instead of throwing before their chunk loads", async () => {
    // A fresh module instance: nothing registered its deferred strings yet.
    vi.resetModules();
    const fresh = await import("./index");
    expect(() => fresh.t("qr.logo.added")).not.toThrow();
    expect(fresh.t("qr.logo.added")).toBe("qr.logo.added");
  });
});

describe("server-only UI strings", () => {
  it("are in neither client dictionary", () => {
    expect(Object.keys(server).some((key) => key in en || key in deferred)).toBe(false);
  });

  it("resolve on the server", () => {
    expect(import.meta.env.SSR).toBe(true);
    expect(t("install.title")).toBe(server["install.title"]);
    expect(t("share.page")).toBe(server["share.page"]);
    expect(t("install.title", {}, "ar")).toBe(arServer["install.title"]);
  });
});

describe("profit margin and markup strings", () => {
  it("are in no other dictionary, and resolve once the pricing shell registered them", async () => {
    const others = { ...en, ...deferred, ...server };
    expect(Object.keys(margin).some((key) => key in others)).toBe(false);
    // The instance `./margin` registers into (an earlier test reset the modules).
    const current = await import("./index");
    await import("./margin");
    expect(current.t("pm.percent")).toBe(margin["pm.percent"]);
    // Reviewed in Arabic; an inflation key still is not.
    expect(current.missingUiKeys("ar")).not.toContain("pm.percent");
    expect(current.missingUiKeys("ar")).toContain("in.result.change");
  });
});

describe("inflation calculator strings", () => {
  it("are in no other dictionary, and resolve once the inflation shell registered them", async () => {
    const others = { ...en, ...deferred, ...server, ...margin };
    expect(Object.keys(inflation).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./inflation");
    expect(current.t("in.result.change")).toBe(inflation["in.result.change"]);
    expect(current.missingUiKeys("ar")).toContain("in.result.change");
  });
});

describe("break-even and ROI strings", () => {
  it("are in no other dictionary, and resolve once their state modules registered them", async () => {
    const others = { ...en, ...deferred, ...server, ...margin, ...inflation };
    expect(Object.keys(breakEven).some((key) => key in others || key in roi)).toBe(false);
    expect(Object.keys(roi).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./break-even");
    await import("./roi");
    expect(current.t("be.result.units")).toBe(breakEven["be.result.units"]);
    expect(current.t("ri.result.annual")).toBe(roi["ri.result.annual"]);
    // Both reviewed in Arabic.
    expect(current.missingUiKeys("ar")).not.toContain("be.result.units");
    expect(current.missingUiKeys("ar")).not.toContain("ri.result.annual");
  });
});

describe("VAT calculator strings", () => {
  it("are in no other dictionary, and resolve once the VAT island registered them", async () => {
    const others = { ...en, ...deferred, ...server, ...margin, ...inflation, ...breakEven, ...roi };
    expect(Object.keys(vat).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./vat");
    expect(current.t("vt.mode.add")).toBe(vat["vt.mode.add"]);
    // Reviewed in Arabic, read on the server only.
    expect(current.missingUiKeys("ar")).not.toContain("vt.mode.add");
    expect(current.t("vt.mode.add", {}, "ar")).toBe(arVat["vt.mode.add"]);
  });
});

describe("time card calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
    };
    expect(Object.keys(timeCard).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./timecard");
    expect(current.t("tc.result.total")).toBe(timeCard["tc.result.total"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("tc.result.total");
  });
});

describe("overtime calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
    };
    expect(Object.keys(overtime).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./overtime");
    expect(current.t("ot.result.total")).toBe(overtime["ot.result.total"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("ot.result.total");
  });
});

describe("dividend calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
    };
    expect(Object.keys(dividend).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./dividend");
    expect(current.t("dv.result.value")).toBe(dividend["dv.result.value"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("dv.result.value");
  });
});

describe("UK take-home pay calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
    };
    expect(Object.keys(takeHome).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./take-home");
    expect(current.t("th.row.incomeTax")).toBe(takeHome["th.row.incomeTax"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("th.row.incomeTax");
  });
});

describe("Australian take-home pay calculator strings", () => {
  it("are in no other dictionary, and resolve with the shared ones once registered", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
    };
    expect(Object.keys(takeHomeAu).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./take-home-au");
    expect(current.t("ta.row.medicareLevy")).toBe(takeHomeAu["ta.row.medicareLevy"]);
    expect(current.t("th.loading")).toBe(takeHome["th.loading"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("ta.row.medicareLevy");
  });
});

describe("useSampleStrings (dev fixtures only)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows sample strings for a fixture but never counts them as reviewed", () => {
    // A key with no reviewed Arabic string (the EXIF remover's).
    useSampleStrings("ar", { "exif.dropzone.label": "اختر الصور" });
    expect(t("exif.dropzone.label", {}, "ar")).toBe("اختر الصور");
    expect(missingUiKeys("ar")).toContain("exif.dropzone.label");
    expect(() => assertReviewedUi("ar", 1)).toThrow();
    useSampleStrings("ar", {});
    expect(t("exif.dropzone.label", {}, "ar")).toBe(en["exif.dropzone.label"]);
  });

  it("refuses outside the dev server", () => {
    vi.stubEnv("DEV", false);
    expect(() => useSampleStrings("ar", {})).toThrow(/dev server/);
  });
});

describe("assertReviewedUi", () => {
  it("allows building no page in a locale without reviewed UI strings", () => {
    expect(() => assertReviewedUi("ar", 0)).not.toThrow();
  });

  it("refuses to publish a page while the locale's UI strings are not all reviewed", () => {
    expect(() => assertReviewedUi("ar", 1)).toThrow(
      /1 page\(s\) have reviewed "ar" content, but \d+ UI strings have no reviewed "ar" translation/,
    );
  });

  it("allows pages once every UI string is reviewed, and always in English", () => {
    const ar = Object.fromEntries(ALL_KEYS.map((key) => [key, "x"]));
    expect(() => assertReviewedUi("ar", 3, { en, ar })).not.toThrow();
    const withoutDeferred = Object.fromEntries(Object.keys(en).map((key) => [key, "x"]));
    expect(() => assertReviewedUi("ar", 3, { en, ar: withoutDeferred })).toThrow();
    expect(() => assertReviewedUi("en", 3)).not.toThrow();
  });
});

describe("the scoped UI gate", () => {
  // Test-only scopes: a published tool `ci`, a registered but unpublished one `ln`; every other
  // key is chrome.
  const claimed = ["ci", "ln", "pr", "pm", "mu", "in", "be", "ri", "qr", "exif", "heic"];
  const namespace = (key: string) => key.split(".")[0] ?? "";
  // The client dictionary's chrome: next-step and privacy lines, rendered on tool pages.
  const CHROME = ["nextStep", "privacy"];
  const scope = (published: string[]) => ({
    published,
    claimed: [
      ...claimed,
      ...Object.keys(en)
        .map(namespace)
        .filter((ns) => !CHROME.includes(ns)),
    ],
  });
  const reviewed = (keep: (key: string) => boolean) =>
    Object.fromEntries(ALL_KEYS.filter(keep).map((key) => [key, "x"]));
  // Built once: rebuilding it for each key made the gate tests take seconds.
  const notChrome = scope([]).claimed;
  const isChrome = (key: string) => !inStringScope(key, notChrome);

  it("matches namespaces and key prefixes, whole segments only", () => {
    expect(inStringScope("ci.rate", ["ci"])).toBe(true);
    expect(inStringScope("ln.currency.hint", ["ln.currency"])).toBe(true);
    expect(inStringScope("ln.currency", ["ln.currency"])).toBe(true);
    expect(inStringScope("ln.currencyCode", ["ln.currency"])).toBe(false);
    expect(inStringScope("cix.rate", ["ci"])).toBe(false);
  });

  it("asks for the chrome and the published tools' strings only", () => {
    const missing = missingUiKeys("ar", { en }, scope(["ci"]));
    expect(missing).toContain("breadcrumb.home");
    expect(missing).toContain("nextStep.heading");
    expect(missing).toContain("ci.copyFailed");
    expect(missing.some((key) => key.startsWith("ln."))).toBe(false);
    expect(missing.some((key) => key.startsWith("qr."))).toBe(false);
    expect(missing.toSorted()).toEqual(
      ALL_KEYS.filter((key) => isChrome(key) || key.startsWith("ci.")).toSorted(),
    );
  });

  it("fails on a missing key in a published tool's scope or in the chrome", () => {
    const allCi = (key: string) => isChrome(key) || key.startsWith("ci.");
    const ar = reviewed(allCi);
    expect(() => assertReviewedUi("ar", 1, { en, ar }, scope(["ci"]))).not.toThrow();
    const noTool = reviewed((key) => allCi(key) && key !== "ci.copyFailed");
    expect(() => assertReviewedUi("ar", 1, { en, ar: noTool }, scope(["ci"]))).toThrow(
      /1 UI strings .* \(first: "ci\.copyFailed"\)/,
    );
    const noChrome = reviewed((key) => allCi(key) && key !== "breadcrumb.home");
    expect(() => assertReviewedUi("ar", 1, { en, ar: noChrome }, scope(["ci"]))).toThrow(
      /first: "breadcrumb\.home"/,
    );
  });

  it("ignores the tools that are not published, and a key prefix covers only its keys", () => {
    const ar = reviewed((key) => isChrome(key) || key.startsWith("ci."));
    expect(() => assertReviewedUi("ar", 2, { en, ar }, scope(["ci"]))).not.toThrow();
    expect(() => assertReviewedUi("ar", 2, { en, ar }, scope(["ci", "ln.reset"]))).toThrow(
      /1 UI strings .* \(first: "ln\.reset"\)/,
    );
  });

  it("keeps the old results: no page, English, and no scope", () => {
    expect(() => assertReviewedUi("ar", 0, { en }, scope(["ci"]))).not.toThrow();
    expect(missingUiKeys("en", UI_EN, scope(["ci"]))).toEqual([]);
    expect(missingUiKeys("ar", { en, ar: {} }).toSorted()).toEqual(ALL_KEYS.toSorted());
  });
});

describe("localeStrings (island strings)", () => {
  it("passes exactly the reviewed strings a tool's scope covers", () => {
    const ar = { "ci.copyFailed": "r", "ci.years": "y", "ln.reset": "z", "breadcrumb.home": "h" };
    expect(localeStrings("ar", ["ci"], { en, ar })).toEqual({
      "ci.copyFailed": "r",
      "ci.years": "y",
    });
    expect(localeStrings("ar", ["ln.reset"], { en, ar })).toEqual({ "ln.reset": "z" });
    expect(localeStrings("ar", ["qr"], { en, ar })).toEqual({});
  });

  it("passes the loan calculator its reviewed strings, and a tool without any none", () => {
    const loan = localeStrings("ar", ["ln"]);
    expect(Object.keys(loan).toSorted()).toEqual(
      Object.keys(arClient)
        .filter((key) => key.startsWith("ln."))
        .toSorted(),
    );
    expect(loan["ln.reset"]).toBe(arClient["ln.reset"]);
    expect(localeStrings("ar", ["exif"])).toEqual({});
  });

  it("lets registered strings of the page locale win over English, so no key falls back", async () => {
    vi.resetModules();
    const fresh = await import("./index");
    expect(fresh.t("exif.dropzone.label", {}, "ar")).toBe(en["exif.dropzone.label"]);
    fresh.addDeferredUi("ar", { "exif.dropzone.label": "ar choose images" });
    expect(fresh.t("exif.dropzone.label", {}, "ar")).toBe("ar choose images");
    expect(fresh.t("exif.dropzone.label", {}, "en")).toBe(en["exif.dropzone.label"]);
  });
});

describe("Arabic dictionary files", () => {
  // One ui.<part>.ar.json beside each ui.<part>.en.json, holding only its English twin's keys.
  const files = readdirSync("src/i18n").filter((name) => /^ui.*\.ar\.json$/.test(name));

  it("mirror the English layout, key for key", () => {
    for (const file of files) {
      const twin = file.replace(/\.ar\.json$/, ".en.json");
      const english = Object.keys(JSON.parse(readFileSync(`src/i18n/${twin}`, "utf8")));
      const keys = Object.keys(JSON.parse(readFileSync(`src/i18n/${file}`, "utf8")));
      expect(
        keys.filter((key) => !english.includes(key)),
        file,
      ).toEqual([]);
    }
  });

  it("are the chrome, loan, Business, ROI and VAT files, every value filled", () => {
    expect(files.toSorted()).toEqual([
      "ui.ar.json",
      "ui.breakeven.ar.json",
      "ui.margin.ar.json",
      "ui.roi.ar.json",
      "ui.server.ar.json",
      "ui.vat.ar.json",
    ]);
    for (const file of files) {
      const values = Object.values(JSON.parse(readFileSync(`src/i18n/${file}`, "utf8")));
      for (const value of values) expect(String(value).trim(), file).not.toBe("");
    }
  });

  it("translate every key of the Business, ROI and VAT dictionaries", () => {
    for (const part of ["margin", "breakeven", "roi", "vat"]) {
      const keys = (locale: string) =>
        Object.keys(JSON.parse(readFileSync(`src/i18n/ui.${part}.${locale}.json`, "utf8")));
      expect(keys("ar"), part).toEqual(keys("en"));
    }
  });

  it("translate every compound interest key of the shared dictionary", () => {
    const ci = (keys: string[]) => keys.filter((key) => key.startsWith("ci."));
    expect(ci(Object.keys(arClient))).toEqual(ci(Object.keys(en)));
    expect(missingUiKeys("ar", undefined, { published: ["ci"], claimed: ["ci"] })).not.toContain(
      "ci.announce",
    );
  });

  // An amount in SAR ends with a period of its own ("ر.س."), so a sentence period right
  // after a placeholder that takes an amount reads "ر.س..". fillPlaceholders drops it for page
  // copy; UI strings filled by t() have no such step, so their Arabic wording ends without
  // one. A placeholder may end a sentence only where it never
  // takes an amount: a count, a file name, a bound written as a plain number, a year.
  it("end no sentence right after a placeholder that can take an amount", () => {
    const NOT_AMOUNTS = ["count", "file", "min", "max", "decimals", "year"];
    for (const file of files) {
      const strings: Record<string, string> = JSON.parse(readFileSync(`src/i18n/${file}`, "utf8"));
      for (const [key, value] of Object.entries(strings)) {
        for (const match of value.matchAll(/\{(\w+)\}\./g))
          expect(NOT_AMOUNTS, `${file} ${key}: "{${match[1]}}."`).toContain(match[1]);
      }
    }
    expect(t("ci.announce", { value: "‏1,000.00 ر.س.‏" }, "ar")).not.toMatch(/ر\.س\.\p{Cf}*\./u);
    expect(t("ln.announce", { label: "x", value: "‏1,000.00 ر.س.‏" }, "ar")).not.toMatch(
      /ر\.س\.\p{Cf}*\./u,
    );
  });

  it("glue no Arabic letter to a placeholder", () => {
    // «و{interest}» reads as one word with the amount once the value is filled in.
    for (const file of files) {
      const strings: Record<string, string> = JSON.parse(readFileSync(`src/i18n/${file}`, "utf8"));
      for (const [key, value] of Object.entries(strings))
        expect(value, `${file} ${key}`).not.toMatch(/\p{Script=Arabic}\{/u);
    }
  });
});

describe("the reviewed Arabic strings' placeholders", () => {
  const FSI = "\u2068";
  const PDI = "\u2069";

  it("are isolated on the server, so each filled value keeps its own direction", () => {
    expect(t("ln.payment.extra", { extra: "1,234.50 SAR" }, "ar")).toBe(
      (arClient["ln.payment.extra"] ?? "").replace("{extra}", `${FSI}1,234.50 SAR${PDI}`),
    );
    expect(localeStrings("ar", ["ln"])["ln.announce"]).toBe(
      `${FSI}{label}${PDI}: ${FSI}{value}${PDI}`,
    );
  });

  it("isolate the percentage in the pricing note", () => {
    expect(localeStrings("ar", ["pr"])["pr.note.rounded"]).toContain(`${FSI}{percent}${PDI}`);
  });

  it("stay bare in machine-readable output, and in English", () => {
    expect(t("ln.schedule.csvAmount", { label: "x", currency: "SAR" }, "ar")).toBe("x (SAR)");
    expect(t("ln.payment.extra", { extra: "$1.00" })).toBe("Plus $1.00 extra each period.");
  });
});

describe("isolate", () => {
  const FSI = "\u2068";
  const PDI = "\u2069";
  // Test-only strings, not site copy: an Arabic sentence with a placeholder.
  const dictionaries: Dictionaries = {
    en,
    ar: { "byline.text": "بقلم {author} · تحديث {date}" },
  };

  it("wraps text in FSI … PDI and leaves the text unchanged", () => {
    expect(isolate("5–10%")).toBe(`${FSI}5–10%${PDI}`);
    expect(isolate("")).toBe(`${FSI}${PDI}`);
  });

  it("isolates a range such as 5–10% inside Arabic text", () => {
    const sentence = `العائد ${isolate("5–10%")} سنوياً`;
    expect(sentence).toContain(`${FSI}5–10%${PDI}`);
    expect(sentence.match(/\u2068(.*?)\u2069/u)?.[1]).toBe("5–10%");
  });

  it("keeps the author name exact, in Latin script, inside Arabic text", () => {
    const date = contentFormatters("ar")
      .date({ dateStyle: "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(2026, 10, 7)));
    const line = t(
      "byline.text",
      { author: isolate(AUTHOR), date: isolate(date) },
      "ar",
      dictionaries,
    );
    expect(AUTHOR).toBe("Suliaman İbrahim");
    expect(line).toContain(`${FSI}Suliaman İbrahim${PDI}`);
    expect(line.normalize("NFC")).toContain("Suliaman İbrahim");
    expect(line).not.toMatch(NON_LATIN_DIGIT);
    expect(line).toMatch(/\u2068[^\u2069]*2026[^\u2069]*\u2069/u);
  });
});

describe("t", () => {
  const dictionaries: Dictionaries = {
    en: { ...en, ...server, "lang.switcherLabel": "Language: {current}" },
    es: { "site.name": "Herramientas Avelqor" },
  };

  it("returns the English string by default", () => {
    expect(t("a11y.skipToContent")).toBe("Skip to content");
  });

  it("uses the locale's string and falls back to English per key", () => {
    expect(t("site.name", {}, "es", dictionaries)).toBe("Herramientas Avelqor");
    expect(t("a11y.skipToContent", {}, "es", dictionaries)).toBe("Skip to content");
  });

  it("fills placeholders and rejects missing params", () => {
    expect(t("lang.switcherLabel", { current: "English" }, "en", dictionaries)).toBe(
      "Language: English",
    );
    expect(() => t("lang.switcherLabel", {}, "en", dictionaries)).toThrow(
      /missing param "current"/,
    );
  });
});

describe("tParts", () => {
  const dictionaries: Dictionaries = {
    en,
    es: { "byline.text": "{date} · Por {author}" },
  };

  it("splits a string around its placeholders", () => {
    expect(tParts("byline.text")).toEqual([
      { text: "By " },
      { param: "author" },
      { text: " · Updated " },
      { param: "date" },
    ]);
  });

  it("keeps the locale's word order and drops empty text", () => {
    expect(tParts("byline.text", "es", dictionaries)).toEqual([
      { param: "date" },
      { text: " · Por " },
      { param: "author" },
    ]);
  });

  it("returns a string without placeholders as one text part", () => {
    expect(tParts("breadcrumb.home")).toEqual([{ text: "Home" }]);
  });
});

describe("formatters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats content in the page locale, USD by default", () => {
    const f = contentFormatters("en");
    expect(f.currency().format(1234.5)).toBe("$1,234.50");
    expect(f.number({ maximumFractionDigits: 1 }).format(0.25)).toBe("0.3");
    const day = new Date(Date.UTC(2026, 9, 31));
    expect(f.date({ dateStyle: "long", timeZone: "UTC" }).format(day)).toBe("October 31, 2026");
  });

  it("reads the browser locale, falling back to en-US", () => {
    vi.stubGlobal("navigator", { languages: ["de-DE", "en"], language: "de-DE" });
    expect(browserLocale()).toBe("de-DE");
    expect(toolFormatters().currency("EUR").format(1234.5)).toBe(
      new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(1234.5),
    );

    vi.stubGlobal("navigator", { languages: [], language: "fr-FR" });
    expect(browserLocale()).toBe("fr-FR");

    vi.stubGlobal("navigator", { languages: ["not a locale!"], language: "" });
    expect(browserLocale()).toBe("en-US");

    vi.stubGlobal("navigator", undefined);
    expect(browserLocale()).toBe("en-US");
  });

  it("uses Western digits in every locale", () => {
    const day = new Date(Date.UTC(2026, 10, 7));
    // ar-EG and ar-SA default to Arabic-Indic digits, fa and ur-IN to extended ones.
    for (const locale of ["ar-EG", "ar-SA", "fa", "ur-IN"]) {
      expect(new Intl.NumberFormat(locale).format(1234.5)).toMatch(NON_LATIN_DIGIT);
      const f = toolFormatters(locale);
      expect(f.number().resolvedOptions().numberingSystem).toBe("latn");
      expect(f.number().format(1234.5)).not.toMatch(NON_LATIN_DIGIT);
      expect(f.number({ style: "percent" }).format(0.05)).toMatch(/5/);
      expect(f.currency().format(1234.5)).not.toMatch(NON_LATIN_DIGIT);
      expect(f.date({ dateStyle: "long", timeZone: "UTC" }).format(day)).not.toMatch(
        NON_LATIN_DIGIT,
      );
    }
  });

  // On Arabic pages the islands format in the page locale `ar` (Western digits),
  // never the browser region; the currency shown still follows the region (locale-currency.ts).
  it("formats tool values in ar the same for every Arabic region the pin replaces", () => {
    const day = new Date(Date.UTC(2026, 1, 3));
    const f = toolFormatters("ar");
    expect(f.locale).toBe("ar");
    // Intl writes a left-to-right mark (U+200E) before the minus sign and around "%".
    expect(f.number().format(-1234567.891)).toBe("‎-1,234,567.891");
    expect(f.number({ style: "percent", maximumFractionDigits: 2 }).format(0.0525)).toMatch(
      /^5\.25‎?%‎?$/,
    );
    expect(f.currency("SAR").format(1234.5)).toMatch(/1,234\.50/);
    expect(f.date({ month: "long", timeZone: "UTC" }).format(day)).toBe("فبراير");
    expect(f.date({ dateStyle: "long", timeZone: "UTC" }).format(day)).not.toMatch(NON_LATIN_DIGIT);
    // What the region would give unpinned: ar-SA writes "٪", ar-MA groups with "." and ar-EG and
    // ar-IQ follow ar. Pinned, all four format as ar.
    expect(toolFormatters("ar-SA").number({ style: "percent" }).format(0.05)).toContain("٪");
    expect(toolFormatters("ar-MA").number().format(1234.5)).toMatch(/1\.234,5/);
    for (const region of ["ar-IQ", "ar-EG"])
      expect(toolFormatters(region).number().format(1234.5), region).toBe(
        f.number().format(1234.5),
      );
  });

  it("formats Arabic page content with Western digits, however a caller asks", () => {
    const f = contentFormatters("ar");
    const number = f.number({ numberingSystem: "arab" } as Intl.NumberFormatOptions);
    expect(number.resolvedOptions().numberingSystem).toBe("latn");
    expect(number.format(1234.5)).toBe("1,234.5");
    expect(f.number({ style: "percent" }).format(0.05)).toMatch(/^\D*5\D*$/);
    expect(
      f.date({ dateStyle: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 7))),
    ).toContain("2026");
  });

  // In right-to-left text the sign of "US$" takes the paragraph's direction and shows as
  // "$US" (reproduced in Chromium on /ar/compound-interest-calculator/ with an en-US browser).
  it("isolates a Latin currency symbol with a sign in Arabic, and nothing else", () => {
    const LRI = "⁦";
    const PDI = "⁩";
    const raw = (locale: string, currency: string) =>
      new Intl.NumberFormat(locale, { style: "currency", currency, numberingSystem: "latn" });
    const split = ["USD", "CAD", "BRL", "AUD", "GBP", "JPY", "CNY", "MXN", "HKD", "NZD", "TWD"];
    for (const f of [toolFormatters("ar"), contentFormatters("ar"), toolFormatters("ar-EG")]) {
      for (const code of split) {
        const symbol = raw(f.locale, code)
          .formatToParts(1234.5)
          .find((part) => part.type === "currency")?.value;
        const text = f.currency(code).format(1234.5);
        expect(text, code).toContain(`${LRI}${symbol}${PDI}`);
        // The same characters as Intl's, the isolate aside.
        expect(text.replace(/[⁦⁩]/g, ""), code).toBe(raw(f.locale, code).format(1234.5));
      }
      // Arabic-script symbols, a lone sign and a symbol of letters only stay exactly as Intl writes them.
      for (const code of ["SAR", "EGP", "AED", "EUR", "CHF", "TRY", "INR", "XOF"])
        expect(f.currency(code).format(-1234.5), code).toBe(raw(f.locale, code).format(-1234.5));
    }
    // A `number` format with a currency style is isolated the same way, and `format` can be
    // passed on unbound, like Intl's own.
    const { format } = contentFormatters("ar").number({ style: "currency", currency: "USD" });
    expect(format(5)).toContain(`${LRI}US$${PDI}`);
    expect(contentFormatters("ar").number().format(1234.5)).toBe("1,234.5");
    // Locales outside the site's right-to-left list (i18nConfig.rtl) are untouched.
    for (const locale of ["en", "en-CA", "pt-BR", "he"])
      for (const code of ["USD", "CAD", "BRL"])
        expect(toolFormatters(locale).currency(code).format(1234.5)).toBe(
          raw(locale, code).format(1234.5),
        );
  });
});

describe("barcode generator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
    };
    expect(Object.keys(barcode).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./barcode");
    expect(current.t("bc.result")).toBe(barcode["bc.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("bc.result");
  });
});

describe("age calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
    };
    expect(Object.keys(age).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./age");
    expect(current.t("ag.result")).toBe(age["ag.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("ag.result");
  });
});

describe("days between dates strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
    };
    expect(Object.keys(daysBetween).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./days-between");
    expect(current.t("db.result")).toBe(daysBetween["db.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("db.result");
  });
});

describe("days from today strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
    };
    expect(Object.keys(daysFromToday).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./days-from-today");
    expect(current.t("df.result")).toBe(daysFromToday["df.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("df.result");
  });
});

describe("word counter strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
      ...daysFromToday,
    };
    expect(Object.keys(wordCounter).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./word-counter");
    expect(current.t("wc.result")).toBe(wordCounter["wc.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("wc.result");
  });
});

describe("text compare strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
      ...daysFromToday,
      ...wordCounter,
    };
    expect(Object.keys(textCompare).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./text-compare");
    expect(current.t("tx.result")).toBe(textCompare["tx.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("tx.result");
  });
});

describe("number to words strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
      ...daysFromToday,
      ...wordCounter,
      ...textCompare,
    };
    expect(Object.keys(numberWords).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./number-to-words");
    expect(current.t("nw.result")).toBe(numberWords["nw.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("nw.result");
  });
});

describe("grade calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
      ...daysFromToday,
      ...wordCounter,
      ...textCompare,
      ...numberWords,
    };
    expect(Object.keys(grade).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./grade-calculator");
    expect(current.t("gc.result")).toBe(grade["gc.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("gc.result");
  });
});

describe("GPA calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
      ...daysFromToday,
      ...wordCounter,
      ...textCompare,
      ...numberWords,
      ...grade,
    };
    expect(Object.keys(gpa).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./gpa-calculator");
    expect(current.t("gpa.result")).toBe(gpa["gpa.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("gpa.result");
  });
});

describe("average calculator strings", () => {
  it("are in no other dictionary, and resolve once the island registered them", async () => {
    const others = {
      ...en,
      ...deferred,
      ...server,
      ...margin,
      ...inflation,
      ...breakEven,
      ...roi,
      ...vat,
      ...takeHome,
      ...takeHomeAu,
      ...timeCard,
      ...overtime,
      ...dividend,
      ...barcode,
      ...age,
      ...daysBetween,
      ...daysFromToday,
      ...wordCounter,
      ...textCompare,
      ...numberWords,
      ...grade,
      ...gpa,
    };
    expect(Object.keys(average).some((key) => key in others)).toBe(false);
    const current = await import("./index");
    await import("./average-calculator");
    expect(current.t("av.result")).toBe(average["av.result"]);
    // English only: no reviewed Arabic string.
    expect(current.missingUiKeys("ar")).toContain("av.result");
  });
});
