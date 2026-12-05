import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UMAMI } from "../src/config/site";
import { THEME_SCRIPT, THEME_SCRIPT_HASH } from "../src/config/theme";
import { NOINDEX_PAGES } from "../src/i18n/config";
import {
  type BuiltPage,
  contentSecurityPolicy,
  type HeadersInput,
  inlineSources,
  MAX_RULES,
  noindexPaths,
  pagePath,
  permissionsPolicy,
  renderHeaders,
  scannerPaths,
} from "./headers";

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

/** Parses `_headers` text into pattern → header lines (`! Name` kept as is). */
function rules(text: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    if (!line.startsWith(" ")) {
      current = [];
      map.set(line, current);
    } else current?.push(line.trim());
  }
  return map;
}

const value = (lines: readonly string[] | undefined, name: string) =>
  lines
    ?.find((line) => line.toLowerCase().startsWith(`${name.toLowerCase()}:`))
    ?.slice(name.length + 1)
    .trim();

const ISLAND = 'customElements.define("astro-island",class{})';
const theme = `<script>${THEME_SCRIPT}</script>`;
const page = (path: string | null, html: string): BuiltPage => ({
  path,
  sources: inlineSources(html),
});

const input = (overrides: Partial<HeadersInput> = {}): HeadersInput => ({
  pages: [
    page(null, `<head>${theme}<style>a{}</style></head>`),
    page("/", `<head>${theme}<style>a{}</style></head>`),
    page(
      "/exif-remover/",
      `<head>${theme}<script type="application/ld+json">{"@type":"WebPage"}</script><style>b{}</style></head><body><script>${ISLAND}</script><script type="module" src="/_astro/x.js"></script></body>`,
    ),
  ],
  wasmScripts: [],
  scannerPaths: scannerPaths(["en", "ar"]),
  ...overrides,
});

describe("inlineSources", () => {
  it("hashes the theme bootstrap exactly as src/config/theme.ts records", () => {
    expect(inlineSources(theme).scripts).toEqual([THEME_SCRIPT_HASH]);
  });

  it("hashes inline scripts a browser runs and every <style>, once each", () => {
    const html = `${theme}<script type="module">${ISLAND}</script><script>${ISLAND}</script><style>x{}</style><style>x{}</style>`;
    expect(inlineSources(html)).toEqual({
      scripts: [THEME_SCRIPT_HASH, hash(ISLAND)],
      styles: [hash("x{}")],
      styleAttributes: [],
      umami: false,
    });
  });

  it("notes the Umami script by its exact URL, not by its origin", () => {
    const tag = (src: string) => `<script defer src="${src}" data-website-id="x"></script>`;
    expect(inlineSources(tag(UMAMI.src))).toMatchObject({ scripts: [], umami: true });
    expect(inlineSources(tag("https://cloud.umami.is/other.js")).umami).toBe(false);
  });

  it("skips data blocks and external scripts", () => {
    const html =
      '<script type="application/ld+json">{}</script><script type="application/json" data-x>[]</script><script type="module" src="/a.js"></script><script src=/b.js></script>';
    expect(inlineSources(html).scripts).toEqual([]);
  });

  it("finds style attributes in markup, not in script or style text", () => {
    const html =
      '<script>el.setAttribute("style","x")</script><style>p[style=""]{}</style><span class="a" style="color:red">x</span><p data-style="ok">';
    expect(inlineSources(html).styleAttributes).toEqual(['<span class="a" style="color:red">']);
  });
});

describe("contentSecurityPolicy", () => {
  const policy = contentSecurityPolicy({ scripts: [THEME_SCRIPT_HASH], styles: [hash("a{}")] });

  it("matches the security header table, with form-action 'self'", () => {
    expect(policy).toBe(
      [
        "default-src 'self'",
        `script-src 'self' ${THEME_SCRIPT_HASH} https://static.cloudflareinsights.com`,
        `style-src 'self' ${hash("a{}")}`,
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self' https://cloudflareinsights.com",
        "worker-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "upgrade-insecure-requests",
      ].join("; "),
    );
  });

  it("never allows unsafe sources; WASM only when asked", () => {
    for (const unsafe of [
      "'unsafe-inline'",
      "'unsafe-eval'",
      "'unsafe-hashes'",
      "wasm-unsafe-eval",
    ])
      expect(policy).not.toContain(unsafe);
    expect(contentSecurityPolicy({ scripts: [], styles: [] }, { wasm: true })).toContain(
      "script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com;",
    );
  });
});

describe("contentSecurityPolicy with Umami", () => {
  const sources = { scripts: [THEME_SCRIPT_HASH], styles: [] };
  const directive = (policy: string, name: string) =>
    policy.split("; ").find((part) => part.startsWith(`${name} `));

  it("allows the script and the event endpoint only on a page that loads it", () => {
    const policy = contentSecurityPolicy({ ...sources, umami: true });
    expect(directive(policy, "script-src")).toBe(
      `script-src 'self' ${THEME_SCRIPT_HASH} https://static.cloudflareinsights.com https://cloud.umami.is`,
    );
    expect(directive(policy, "connect-src")).toBe(
      "connect-src 'self' https://cloudflareinsights.com https://gateway.umami.is",
    );
    expect(contentSecurityPolicy(sources)).not.toContain("umami");
  });

  it("gives script-src and connect-src each their own origin, never the other's", () => {
    const scriptOrigin = new URL(UMAMI.src).origin;
    const sendOrigin = new URL(UMAMI.sendOrigin).origin;
    expect(scriptOrigin).not.toBe(sendOrigin);
    const policy = contentSecurityPolicy({ ...sources, umami: true });
    const script = directive(policy, "script-src")?.split(" ") ?? [];
    const connect = directive(policy, "connect-src")?.split(" ") ?? [];
    expect(script).toContain(scriptOrigin);
    expect(script).not.toContain(sendOrigin);
    expect(connect).toContain(sendOrigin);
    expect(connect).not.toContain(scriptOrigin);
    for (const part of policy.split("; ")) {
      if (part.startsWith("script-src ") || part.startsWith("connect-src ")) continue;
      expect(part, part).not.toContain("umami");
    }
  });

  it("gives a page with the script its own rule when the 404 page has none", () => {
    const text = renderHeaders(
      input({
        pages: [
          page(null, `<head>${theme}</head>`),
          page("/", `<head>${theme}<script is:inline defer src="${UMAMI.src}"></script></head>`),
        ],
      }),
    );
    const map = rules(text);
    expect(value(map.get("/*"), "Content-Security-Policy")).not.toContain("umami");
    const policy = value(map.get("/"), "Content-Security-Policy");
    expect(policy).toContain(
      `script-src 'self' ${THEME_SCRIPT_HASH} https://static.cloudflareinsights.com https://cloud.umami.is;`,
    );
    expect(policy).toContain(
      "connect-src 'self' https://cloudflareinsights.com https://gateway.umami.is;",
    );
  });
});

describe("renderHeaders", () => {
  const text = renderHeaders(input());
  const map = rules(text);

  it("sets the fixed security headers and the 404 page's policy on /*", () => {
    const all = map.get("/*");
    expect(value(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(value(all, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value(all, "X-Frame-Options")).toBe("DENY");
    expect(value(all, "Permissions-Policy")).toBe(permissionsPolicy());
    expect(value(all, "Content-Security-Policy")).toBe(
      contentSecurityPolicy({ scripts: [THEME_SCRIPT_HASH], styles: [hash("a{}")] }),
    );
    expect(text).not.toContain("Report-Only");
  });

  it("gives a page with other inline code its own policy and detaches the base one", () => {
    const lines = map.get("/exif-remover/");
    expect(lines?.[0]).toBe("! Content-Security-Policy");
    expect(value(lines, "Content-Security-Policy")).toBe(
      contentSecurityPolicy({ scripts: [THEME_SCRIPT_HASH, hash(ISLAND)], styles: [hash("b{}")] }),
    );
    // A page whose policy equals the base needs no rule.
    expect(map.has("/")).toBe(false);
  });

  it("caches hashed assets and fonts for a year as immutable", () => {
    for (const pattern of ["/_astro/*", "/fonts/*"])
      expect(value(map.get(pattern), "Cache-Control")).toBe("public, max-age=31536000, immutable");
  });

  it("allows WASM only in the scripts that compile it", () => {
    expect(text).not.toContain("wasm-unsafe-eval");
    const withWasm = rules(renderHeaders(input({ wasmScripts: ["/_astro/heic-worker-A1.js"] })));
    const worker = withWasm.get("/_astro/heic-worker-A1.js");
    expect(worker?.[0]).toBe("! Content-Security-Policy");
    expect(value(worker, "Content-Security-Policy")).toContain("'wasm-unsafe-eval'");
    for (const [pattern, lines] of withWasm)
      if (pattern !== "/_astro/heic-worker-A1.js")
        expect(lines.join("\n"), pattern).not.toContain("wasm-unsafe-eval");
  });

  it("allows camera and clipboard-read only on the scanner's paths in every locale", () => {
    expect(scannerPaths(["en", "ar"])).toEqual(["/qr-code-scanner/", "/ar/qr-code-scanner/"]);
    for (const path of ["/qr-code-scanner/", "/ar/qr-code-scanner/"]) {
      const lines = map.get(path);
      expect(lines?.[0], path).toBe("! Permissions-Policy");
      expect(value(lines, "Permissions-Policy"), path).toContain("camera=(self)");
      expect(value(lines, "Permissions-Policy"), path).toContain("clipboard-read=(self)");
    }
    expect(permissionsPolicy()).toContain("camera=()");
    expect(permissionsPolicy()).toContain("clipboard-read=()");
    expect(permissionsPolicy()).not.toMatch(/clipboard-write|web-share/);
  });

  it("lists exactly the expected disabled features, none Chromium reports as unrecognized", () => {
    // Chromium on Linux logs "Unrecognized feature: 'bluetooth'" for this header, and the
    // console-clean e2e specs fail on any console error: a new feature needs a check on the CI
    // Chromium before it is added here.
    expect(permissionsPolicy().split(", ")).toEqual(
      [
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
      ].map((feature) => `${feature}=()`),
    );
    expect(permissionsPolicy()).not.toContain("bluetooth");
    expect(permissionsPolicy(true).split(", ")).toContain("camera=(self)");
  });

  it("sends noindex on every host for a noindex locale's paths", () => {
    // The site holds back no locale since the Arabic pages were approved, only the pages
    // in NOINDEX_PAGES.
    expect(noindexPaths()).toEqual(NOINDEX_PAGES.map((page) => `${page}*`));
    expect(noindexPaths([], [])).toEqual([]);
    // A held-back page gets one rule, which also matches the page itself (as /ar/* matches /ar/).
    expect(noindexPaths([], ["/ar/business/"])).toEqual(["/ar/business/*"]);
    expect(noindexPaths(["ar"], ["/ar/business/"])).toEqual(["/ar/*", "/ar/business/*"]);
    const withAr = rules(renderHeaders(input({ noindexPaths: noindexPaths(["ar"], []) })));
    expect(value(withAr.get("/ar/*"), "X-Robots-Tag")).toBe("noindex");
    // Removing the locale from i18nConfig.noindex removes the rule, and nothing else changes.
    const without = rules(renderHeaders(input({ noindexPaths: [] })));
    expect(without.has("/ar/*")).toBe(false);
    expect([...withAr.keys()].filter((pattern) => pattern !== "/ar/*")).toEqual([
      ...without.keys(),
    ]);
  });

  it("sends noindex only on the pages.dev hosts, never on another host-less path rule", () => {
    const hosts = [
      "https://avelqor-tools.pages.dev/*",
      "https://:version.avelqor-tools.pages.dev/*",
    ];
    for (const host of hosts) expect(value(map.get(host), "X-Robots-Tag")).toBe("noindex");
    for (const [pattern, lines] of map) {
      if (hosts.includes(pattern)) continue;
      expect(lines.join("\n"), pattern).not.toContain("X-Robots-Tag");
    }
  });

  it("never sets COOP or COEP", () => {
    expect(text).not.toMatch(/Cross-Origin-(Opener|Embedder)-Policy/i);
  });

  it("fails on a server-rendered style attribute", () => {
    const bad = page("/x/", '<span style="color:red">x</span>');
    expect(() => renderHeaders(input({ pages: [...input().pages, bad] }))).toThrow(
      /Style attributes in server-rendered HTML.*\/x\//s,
    );
  });

  it("fails without a 404 page and above Cloudflare's rule limit", () => {
    expect(() => renderHeaders(input({ pages: input().pages.slice(1) }))).toThrow(/404/);
    const many = Array.from({ length: MAX_RULES }, (_, i) =>
      page(`/p${i}/`, `<style>${i}</style>`),
    );
    expect(() => renderHeaders(input({ pages: [...input().pages, ...many] }))).toThrow(/rules/);
  });
});

describe("pagePath", () => {
  it("maps built files to URL paths", () => {
    expect(pagePath("index.html")).toBe("/");
    expect(pagePath(join("exif-remover", "index.html"))).toBe("/exif-remover/");
    expect(pagePath("404.html")).toBeNull();
    expect(() => pagePath("a.html")).toThrow();
  });
});
