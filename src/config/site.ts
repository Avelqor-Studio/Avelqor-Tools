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
 * Umami Cloud: the tracker script, the origin the script posts events to (its `/api/send`
 * endpoint, on a different origin from the script), this site's website ID and the only host
 * that sends events. Public by design: they ship in the page. scripts/headers.ts allows the
 * script origin in `script-src` and the send origin in `connect-src` on pages with the tag.
 */
export const UMAMI = {
  src: "https://cloud.umami.is/script.js",
  sendOrigin: "https://gateway.umami.is",
  websiteId: "78d80bd0-e0d2-4583-b5c7-6d1148d80e2f",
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
