/** Site-wide constants. tests/unit/site.test.ts checks the author name. */

/**
 * Exactly "Suliaman İbrahim" (the author's legal name; İ U+0130). Never ASCII-fold it, never put it
 * through text-transform or JS case conversion.
 */
export const AUTHOR = "Suliaman İbrahim";

/** @public Read by the About, Contact and Privacy pages. */
export const CONTACT_EMAIL = "contact@avelqor.com";

/** The Avelqor studio (G6): linked from the footer and "Who built this". */
export const STUDIO_URL = "https://avelqor.com";

/**
 * Cloudflare Web Analytics site token for tools.avelqor.com (manual snippet). Public by
 * design: it ships in the page. Loaded by src/scripts/analytics.ts in production builds only.
 */
export const ANALYTICS_TOKEN = "6570bc2c7d954a0caa914e5acfc95dad";

/**
 * Umami, self-hosted at umami.avelqor.com: the tracker script, this site's website
 * ID and the only host that sends events. Public by design: they ship in the page.
 */
export const UMAMI = {
  src: "https://umami.avelqor.com/script.js",
  websiteId: "22cfb3b1-a92c-4bd9-bec2-c3bfc554e31a",
  host: "tools.avelqor.com",
} as const;

/**
 * `<meta name="theme-color">` per color scheme: the page color `--paper` from tokens.css, which the
 * header and footer also use.
 * tests/unit/site.test.ts and tests/e2e/layout.spec.ts keep them equal; public/site.webmanifest
 * uses the light value.
 */
/**
 * The default social image for every page: one
 * generic light image until per-hub images exist. Built by scripts/og/build.py from the supplied
 * Brand v2 logo, unmodified apart from resizing. tests/unit/site.test.ts checks the file.
 */
export const SOCIAL_IMAGE = {
  path: "/og/default-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
} as const;

export const THEME_COLORS = { light: "#f3f5f4", dark: "#000000" } as const;
