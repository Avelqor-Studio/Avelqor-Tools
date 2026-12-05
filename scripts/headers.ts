// Security and caching headers. After `astro build`,
// this integration writes `dist/_headers` for Cloudflare Pages from the built files themselves:
//
// - Every HTML page gets an enforced Content-Security-Policy whose `script-src` and `style-src` list
//   the SHA-256 of exactly the inline scripts and `<style>` blocks that page contains: the
//   theme bootstrap, Astro's island scripts and Astro's inlined stylesheets. JSON
//   data blocks (`application/ld+json`, `application/json`) never run and get no hash.
// - `/*` carries the 404 page's policy, because Pages serves 404.html for any unmatched path; each
//   other page detaches it (`! Content-Security-Policy`) and sets its own when its hashes differ.
// - A page that loads the Umami script (production builds with SITE_LIVE=true) also
//   allows the script's origin in `script-src` and the origin it sends events to in
//   `connect-src` (two different origins, each only in its own directive); no other page
//   mentions either.
// - A server-rendered `style` attribute fails the build: the policy has no
//   `'unsafe-inline'` or `'unsafe-hashes'`, so the browser would drop it.
// - `'wasm-unsafe-eval'` goes only to the built scripts that compile WebAssembly. Every
//   WASM library runs in a module Worker, and a Worker follows its own response's
//   CSP, so no page needs it; if one ever compiles WASM on the main thread, the e2e zero-violation
//   check fails on that page.
// - Permissions-Policy disables every listed feature; the QR scanner's paths (all enabled locales)
//   get `camera=(self)` and `clipboard-read=(self)`, present before the scanner exists (R2).
// - Hashed build assets (`/_astro/*`) and versioned fonts (`/fonts/*`) are immutable for a year.
// - `X-Robots-Tag: noindex` on the `*.pages.dev` hosts, and on every host for the paths of a locale
//   kept out of search (`/ar/*` while `i18nConfig.noindex` lists `ar`); no other
//   host-less path rule carries it.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { UMAMI } from "../src/config/site.ts";
import { i18nConfig, type Locale, NOINDEX_PAGES } from "../src/i18n/config.ts";

/** Cloudflare Web Analytics, added with the manual snippet. */
const BEACON_SCRIPT = "https://static.cloudflareinsights.com";
const BEACON_CONNECT = "https://cloudflareinsights.com";
/**
 * Umami, only on pages that load it: the script's origin goes to `script-src`, the origin of its
 * `/api/send` endpoint to `connect-src`.
 */
const UMAMI_SCRIPT = new URL(UMAMI.src).origin;
const UMAMI_CONNECT = new URL(UMAMI.sendOrigin).origin;

/** Cloudflare Pages limits for `_headers`: rules per file and characters per header line. */
export const MAX_RULES = 100;
const MAX_LINE = 2000;

const IMMUTABLE = "public, max-age=31536000, immutable";

/** The fixed security headers on every response. */
const FIXED: readonly (readonly [string, string])[] = [
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["X-Frame-Options", "DENY"],
];

/**
 * Features the site never uses, all disabled. `clipboard-write` keeps its default (Copy
 * buttons) and `web-share` its default (CopyLinkButton's share sheet). Only names Chromium
 * recognizes on every platform, so the header logs no parse warnings. `bluetooth` was removed:
 * Chromium on the Linux runner reports it as an unrecognized feature, which the
 * console-clean e2e specs fail on. The site never calls Web Bluetooth.
 */
const DISABLED_FEATURES = [
  "accelerometer",
  "autoplay",
  "browsing-topics",
  "camera",
  "clipboard-read",
  "display-capture",
  "encrypted-media",
  "fullscreen",
  "gamepad",
  "geolocation",
  "gyroscope",
  "hid",
  "idle-detection",
  "local-fonts",
  "magnetometer",
  "microphone",
  "midi",
  "payment",
  "picture-in-picture",
  "publickey-credentials-get",
  "screen-wake-lock",
  "serial",
  "usb",
  "xr-spatial-tracking",
] as const;

/** Features the QR scanner (R2) needs on its own page: camera capture and pasting an image. */
const SCANNER_FEATURES: ReadonlySet<string> = new Set(["camera", "clipboard-read"]);

/** The QR scanner's slug; every locale uses the English slug. */
const SCANNER_SLUG = "qr-code-scanner";

export function permissionsPolicy(scanner = false): string {
  return DISABLED_FEATURES.map((feature) =>
    scanner && SCANNER_FEATURES.has(feature) ? `${feature}=(self)` : `${feature}=()`,
  ).join(", ");
}

/** The scanner's path in every enabled locale: `/qr-code-scanner/`, `/ar/qr-code-scanner/`. */
export function scannerPaths(locales: readonly Locale[] = i18nConfig.enabled): string[] {
  return locales.map((locale) =>
    locale === i18nConfig.defaultLocale ? `/${SCANNER_SLUG}/` : `/${locale}/${SCANNER_SLUG}/`,
  );
}

const sha256 = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

/** Script types a browser runs; anything else (JSON-LD, JSON data, import maps) is data. */
const EXECUTABLE = new Set(["", "module", "text/javascript", "application/javascript"]);

const attribute = (attributes: string, name: string): string | undefined => {
  const match = new RegExp(
    `(?:^|\\s)${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?`,
    "i",
  ).exec(attributes);
  if (!match) return undefined;
  return match[1] ?? match[2] ?? match[3] ?? "";
};

export interface InlineSources {
  /** CSP hash sources of the inline scripts a browser runs, in page order, unique. */
  readonly scripts: readonly string[];
  /** CSP hash sources of the `<style>` elements, in page order, unique. */
  readonly styles: readonly string[];
  /** Opening tags that carry a `style` attribute (must be empty). */
  readonly styleAttributes: readonly string[];
  /** The page loads the Umami script (an external script, not inline code). */
  readonly umami?: boolean;
}

/**
 * The inline code of one built page. Script and style contents are raw text in HTML, so the
 * characters between the tags are exactly what the browser hashes.
 */
export function inlineSources(html: string): InlineSources {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  let umami = false;
  for (const [, attributes = "", body = ""] of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  )) {
    const src = attribute(attributes, "src");
    if (src === UMAMI.src) umami = true;
    if (src !== undefined) continue;
    const type = (attribute(attributes, "type") ?? "").trim().toLowerCase();
    if (EXECUTABLE.has(type)) scripts.add(sha256(body));
  }
  for (const [, body = ""] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    styles.add(sha256(body));
  }
  const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  const styleAttributes = [...markup.matchAll(/<[a-zA-Z][^>]*?\sstyle\s*=[^>]*>/g)].map(
    ([tag]) => tag,
  );
  return { scripts: [...scripts], styles: [...styles], styleAttributes, umami };
}

/** The Content-Security-Policy for a page with these inline sources. */
export function contentSecurityPolicy(
  sources: Pick<InlineSources, "scripts" | "styles" | "umami">,
  { wasm = false }: { readonly wasm?: boolean } = {},
): string {
  const script = ["'self'", ...(wasm ? ["'wasm-unsafe-eval'"] : []), ...sources.scripts];
  const umamiScript = sources.umami ? [UMAMI_SCRIPT] : [];
  const umamiConnect = sources.umami ? [UMAMI_CONNECT] : [];
  return [
    "default-src 'self'",
    `script-src ${[...script, BEACON_SCRIPT, ...umamiScript].join(" ")}`,
    `style-src ${["'self'", ...sources.styles].join(" ")}`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${["'self'", BEACON_CONNECT, ...umamiConnect].join(" ")}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // 'self': the search forms on Home and the 404 page submit to /tools/
    // without JavaScript.
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export interface BuiltPage {
  /** Root-relative URL path (`/`, `/exif-remover/`); `null` for 404.html. */
  readonly path: string | null;
  readonly sources: InlineSources;
}

export interface HeadersInput {
  readonly pages: readonly BuiltPage[];
  /** Root-relative paths of built scripts that compile WebAssembly (`/_astro/x-worker-…js`). */
  readonly wasmScripts: readonly string[];
  readonly scannerPaths: readonly string[];
  /** Path rules kept out of search (`/ar/*`, `/ar/business/*`); none by default. */
  readonly noindexPaths?: readonly string[];
}

/**
 * The path rules kept out of search: `/ar/*` while the `ar` locale is noindex, and
 * each page of `NOINDEX_PAGES` with what lies under it (`/ar/business/*`, which matches the page).
 */
export function noindexPaths(
  locales: readonly Locale[] = i18nConfig.noindex,
  pages: readonly string[] = NOINDEX_PAGES,
): string[] {
  return [...locales.map((locale) => `/${locale}/*`), ...pages.map((page) => `${page}*`)];
}

type Rule = readonly [pattern: string, lines: readonly string[]];

const header = (name: string, value: string) => `${name}: ${value}`;

/** The `_headers` file for a build. Throws on inline style attributes or Cloudflare's limits. */
export function renderHeaders(input: HeadersInput): string {
  const offending = input.pages.flatMap((page) =>
    page.sources.styleAttributes.map((tag) => `${page.path ?? "/404.html"}: ${tag}`),
  );
  if (offending.length > 0)
    throw new Error(`Style attributes in server-rendered HTML:\n- ${offending.join("\n- ")}`);

  const notFound = input.pages.find((page) => page.path === null);
  if (!notFound) throw new Error("No 404.html in the build: /* needs its policy");
  const base = contentSecurityPolicy(notFound.sources);

  const rules: Rule[] = [
    [
      "/*",
      [
        ...FIXED.map(([name, value]) => header(name, value)),
        header("Permissions-Policy", permissionsPolicy()),
        header("Content-Security-Policy", base),
      ],
    ],
    ["/_astro/*", [header("Cache-Control", IMMUTABLE)]],
    ["/fonts/*", [header("Cache-Control", IMMUTABLE)]],
  ];

  const pages = input.pages
    .filter((page): page is BuiltPage & { path: string } => page.path !== null)
    .toSorted((a, b) => a.path.localeCompare(b.path));
  for (const page of pages) {
    const policy = contentSecurityPolicy(page.sources);
    if (policy === base) continue;
    rules.push([
      page.path,
      ["! Content-Security-Policy", header("Content-Security-Policy", policy)],
    ]);
  }

  for (const script of input.wasmScripts.toSorted()) {
    rules.push([
      script,
      [
        "! Content-Security-Policy",
        header(
          "Content-Security-Policy",
          contentSecurityPolicy({ scripts: [], styles: [] }, { wasm: true }),
        ),
      ],
    ]);
  }

  for (const path of input.scannerPaths) {
    rules.push([
      path,
      ["! Permissions-Policy", header("Permissions-Policy", permissionsPolicy(true))],
    ]);
  }

  // A locale kept out of search is noindex on every host.
  for (const path of input.noindexPaths ?? []) {
    rules.push([path, [header("X-Robots-Tag", "noindex")]]);
  }

  // Only the pages.dev hosts are noindex, so only tools.avelqor.com is indexable.
  rules.push(["https://avelqor-tools.pages.dev/*", [header("X-Robots-Tag", "noindex")]]);
  rules.push(["https://:version.avelqor-tools.pages.dev/*", [header("X-Robots-Tag", "noindex")]]);

  if (rules.length > MAX_RULES)
    throw new Error(`_headers has ${rules.length} rules; Cloudflare Pages allows ${MAX_RULES}`);
  const text = rules.map(([pattern, lines]) => [pattern, ...lines.map((l) => `  ${l}`)].join("\n"));
  for (const line of text.join("\n").split("\n")) {
    if (line.length > MAX_LINE)
      throw new Error(`_headers line of ${line.length} characters (limit ${MAX_LINE})`);
  }
  return `# Generated by scripts/headers.ts after the build. Do not edit.\n${text.join("\n\n")}\n`;
}

function files(dir: string, test: (path: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter(test);
}

/** URL path of a built HTML file: `index.html` → `/`, `a/index.html` → `/a/`, 404.html → null. */
export function pagePath(file: string): string | null {
  const parts = file.split(sep).join("/");
  if (parts === "404.html") return null;
  if (parts === "index.html") return "/";
  if (!parts.endsWith("/index.html")) throw new Error(`Unexpected HTML file ${parts}`);
  return `/${parts.slice(0, -"index.html".length)}`;
}

/** Built scripts that compile WebAssembly. */
const COMPILES_WASM =
  /\bWebAssembly\.(?:instantiate|instantiateStreaming|compile|compileStreaming)\b/;

/** Reads a build output folder into the generator's input. */
function readBuild(dist: string): HeadersInput {
  const pages = files(dist, (path) => path.endsWith(".html")).map((path) => ({
    path: pagePath(relative(dist, path)),
    sources: inlineSources(readFileSync(path, "utf8")),
  }));
  const wasmScripts = files(join(dist, "_astro"), (path) => /\.m?js$/.test(path))
    .filter((path) => COMPILES_WASM.test(readFileSync(path, "utf8")))
    .map((path) => `/${relative(dist, path).split(sep).join("/")}`);
  return { pages, wasmScripts, scannerPaths: scannerPaths(), noindexPaths: noindexPaths() };
}

/** Writes `dist/_headers` at the end of `astro build`. */
export function headersIntegration(): AstroIntegration {
  return {
    name: "avelqor:headers",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const dist = fileURLToPath(dir);
        writeFileSync(join(dist, "_headers"), renderHeaders(readBuild(dist)));
      },
    },
  };
}
