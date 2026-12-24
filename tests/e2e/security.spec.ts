/// <reference types="node" />
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { THEME_SCRIPT_HASH } from "../../src/config/theme";
import { isIndexablePath } from "../../src/i18n/config";
import { expect, test } from "./helpers/fixtures";

// every built page, served by the Pages runtime with the generated
// dist/_headers, runs under the enforced policy with zero `securitypolicyviolation` events, and
// sends every security header. The policy is the real one: nothing here loosens it for the test.

const pages = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "index.html")
  .map((entry) => relative("dist", join(entry.parentPath, entry.name)).split(sep).join("/"))
  .map((file) => `/${file.slice(0, -"index.html".length)}`)
  .toSorted();

/** The CSP directives as a map of name → sources. */
const directives = (policy: string) =>
  new Map(
    policy.split(";").map((part) => {
      const [name = "", ...sources] = part.trim().split(/\s+/);
      return [name, sources] as const;
    }),
  );

function expectSec01(headers: Record<string, string>, where: string) {
  const policy = headers["content-security-policy"] ?? "";
  expect(policy, where).not.toBe("");
  expect(headers["content-security-policy-report-only"], where).toBeUndefined();
  const csp = directives(policy);
  expect(csp.get("default-src"), where).toEqual(["'self'"]);
  expect(csp.get("script-src"), where).toContain(THEME_SCRIPT_HASH);
  expect(csp.get("script-src"), where).toContain("https://static.cloudflareinsights.com");
  expect(csp.get("connect-src"), where).toEqual(["'self'", "https://cloudflareinsights.com"]);
  expect(csp.get("img-src"), where).toEqual(["'self'", "data:", "blob:"]);
  expect(csp.get("font-src"), where).toEqual(["'self'"]);
  expect(csp.get("worker-src"), where).toEqual(["'self'"]);
  expect(csp.get("object-src"), where).toEqual(["'none'"]);
  expect(csp.get("base-uri"), where).toEqual(["'self'"]);
  expect(csp.get("form-action"), where).toEqual(["'self'"]);
  expect(csp.get("frame-ancestors"), where).toEqual(["'none'"]);
  expect(csp.has("upgrade-insecure-requests"), where).toBe(true);
  for (const unsafe of [
    "'unsafe-inline'",
    "'unsafe-eval'",
    "'unsafe-hashes'",
    "'wasm-unsafe-eval'",
  ])
    expect(policy, where).not.toContain(unsafe);
  expect(headers["x-content-type-options"], where).toBe("nosniff");
  expect(headers["referrer-policy"], where).toBe("strict-origin-when-cross-origin");
  expect(headers["x-frame-options"], where).toBe("DENY");
  const permissions = headers["permissions-policy"] ?? "";
  for (const feature of ["camera", "microphone", "geolocation", "payment", "usb", "clipboard-read"])
    expect(permissions, where).toContain(`${feature}=()`);
  expect(permissions, where).not.toContain("clipboard-write");
  expect(permissions, where).not.toContain("web-share");
  // Never set. Only *.pages.dev, and a page held out of search until approved, are noindex;
  // this local host is not one of them.
  expect(headers["cross-origin-opener-policy"], where).toBeUndefined();
  expect(headers["cross-origin-embedder-policy"], where).toBeUndefined();
  expect(headers["x-robots-tag"], where).toBe(isIndexablePath(where) ? undefined : "noindex");
}

test("the build has pages to check", () => {
  expect(pages).toContain("/");
  expect(pages.length).toBeGreaterThan(1);
});

for (const path of pages) {
  test(`${path} sends security headers and runs with zero CSP violations`, async ({
    page,
    cspViolations,
  }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    expectSec01(response?.headers() ?? {}, path);
    // Islands hydrate and the header/theme scripts start on idle; wait for both before judging.
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await page.waitForLoadState("networkidle");
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          "requestIdleCallback" in window ? requestIdleCallback(resolve) : setTimeout(resolve, 200),
        ),
    );
    // The theme bootstrap ran under the enforced policy: a stored choice applies before paint.
    await page.evaluate(() => localStorage.setItem("avelqor-theme", "dark"));
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    // Playwright's WebKit reports one style-src-attr violation per <select> (a bare <select> does
    // too; see compound-interest.spec.ts), again after the reload above. Both the violation count
    // and the console message must match exactly; anything else fails.
    const webkitSelectReport =
      "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";
    const isWebkit = page.context().browser()?.browserType().name() === "webkit";
    const quirk = (v: { effectiveDirective: string; blockedURI: string; sample: string }) =>
      isWebkit &&
      v.effectiveDirective === "style-src-attr" &&
      v.blockedURI === "inline" &&
      v.sample === "";
    const selects = await page.locator("select").count();
    const reports = cspViolations.filter(quirk);
    expect(reports.length).toBe(isWebkit ? selects * 2 : 0);
    expect(cspViolations.filter((v) => !quirk(v))).toEqual([]);
    const waived = problems.filter((m) => isWebkit && m === webkitSelectReport);
    expect(waived.length).toBe(isWebkit ? selects * 2 : 0);
    expect(problems.filter((m) => !waived.includes(m))).toEqual([]);
  });
}

test("an unknown path gets the 404 page under the base policy, with zero violations", async ({
  page,
  cspViolations,
}) => {
  const response = await page.goto("/no-such-page/");
  expect(response?.status()).toBe(404);
  expectSec01(response?.headers() ?? {}, "404");
  await page.waitForLoadState("networkidle");
  expect(cspViolations).toEqual([]);
});

test("hashed build assets and fonts are immutable for a year", async ({ page, request }) => {
  await page.goto("/");
  const script = await page.locator("script[src^='/_astro/']").first().getAttribute("src");
  const font = await page.locator("link[rel='preload'][as='font']").getAttribute("href");
  for (const url of [script, font]) {
    expect(url).toBeTruthy();
    const response = await request.get(url as string);
    expect(response.status(), url as string).toBe(200);
    expect(response.headers()["cache-control"], url as string).toBe(
      "public, max-age=31536000, immutable",
    );
  }
  // Pages and unhashed public files keep the Pages default.
  const html = await request.get("/");
  expect(html.headers()["cache-control"] ?? "").not.toContain("immutable");
});

test("only the QR scanner's paths allow camera and clipboard-read (before R2)", async ({
  request,
}) => {
  // The scanner page is not built yet; the Pages runtime applies the path rule to its 404 too.
  for (const path of ["/qr-code-scanner/", "/ar/qr-code-scanner/"]) {
    const permissions = (await request.get(path)).headers()["permissions-policy"] ?? "";
    expect(permissions, path).toContain("camera=(self)");
    expect(permissions, path).toContain("clipboard-read=(self)");
  }
  for (const path of ["/", "/exif-remover/", "/no-such-page/"]) {
    const permissions = (await request.get(path)).headers()["permissions-policy"] ?? "";
    expect(permissions, path).toContain("camera=()");
    expect(permissions, path).toContain("clipboard-read=()");
  }
});
