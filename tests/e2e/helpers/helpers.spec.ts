import type { Page } from "@playwright/test";
import { BEACON_SRC } from "../../../src/scripts/analytics";
import { expectNoAxeViolations } from "./axe";
import { collectCspViolations } from "./csp";
import { expect, test } from "./fixtures";
import { BEACON_RUM_URL, expectNoUserDataRequests, expectNoWasmBeforeInteraction } from "./network";

// Self-tests: each helper must fail on a deliberately bad page and pass on a clean one. Pages are
// served by page.route under /__selftest/ and never exist in dist/. A bad page is asserted with
// `rejects.toThrow(reason)`, so the suite stays green and the reason is checked.

test.skip(({ isMobile }) => isMobile, "the desktop projects cover the helpers");

const WASM_BYTES = "new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])";

interface SelfTestPage {
  readonly body: string;
  readonly headers?: Record<string, string>;
}

/** Serves `pages` by path under /__selftest/; `.wasm` and `.bin` as WASM, anything else as 204. */
async function serve(page: Page, pages: Record<string, SelfTestPage>): Promise<void> {
  await page.route("**/__selftest/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const html = pages[pathname];
    if (html)
      return route.fulfill({
        contentType: "text/html",
        headers: html.headers ?? {},
        body: `<!doctype html><html lang="en"><head><title>Self-test</title></head><body><main><h1>Self-test</h1>${html.body}</main></body></html>`,
      });
    if (/\.(wasm|bin)$/.test(pathname))
      return route.fulfill({
        contentType: "application/wasm",
        body: Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]),
      });
    return route.fulfill({ status: 204 });
  });
}

/** Opens a page whose button runs `onClick` (a script body), and returns the click. */
async function openWithButton(page: Page, onClick: string, path = "/__selftest/network/") {
  await serve(page, {
    [new URL(path, "http://x").pathname]: {
      body: `<button type="button">Run</button><script>document.querySelector("button").onclick = () => { ${onClick} };</script>`,
    },
  });
  await page.goto(path);
  return () => page.getByRole("button", { name: "Run" }).click();
}

test.describe("expectNoUserDataRequests", () => {
  test("fails on a same-origin POST", async ({ page }) => {
    const click = await openWithButton(
      page,
      `fetch("/__selftest/upload", { method: "POST", body: "secret" });`,
    );
    await expect(expectNoUserDataRequests(page, click)).rejects.toThrow(
      /POST https:\/\/127\.0\.0\.1:8788\/__selftest\/upload \(fetch\): same-origin POST/,
    );
  });

  test("fails on a cross-origin GET", async ({ page }) => {
    await page.route("https://example.com/**", (route) => route.abort());
    const click = await openWithButton(page, `fetch("https://example.com/pixel").catch(() => {});`);
    await expect(expectNoUserDataRequests(page, click)).rejects.toThrow(
      /GET https:\/\/example\.com\/pixel .*: cross-origin GET/,
    );
  });

  test("fails on a same-origin GET with a query string", async ({ page }) => {
    const click = await openWithButton(page, `fetch("/__selftest/data?name=secret");`);
    await expect(expectNoUserDataRequests(page, click)).rejects.toThrow(
      /__selftest\/data\?name=secret .*: query string on a same-origin GET/,
    );
  });

  test("fails on a POST made 300 ms after the action resolves", async ({ page }) => {
    const click = await openWithButton(
      page,
      `setTimeout(() => fetch("/__selftest/upload", { method: "POST", body: "late" }), 300);`,
    );
    await expect(expectNoUserDataRequests(page, click)).rejects.toThrow(/same-origin POST/);
  });

  test("fails on a POST from a dedicated worker", async ({ page }) => {
    const click = await openWithButton(
      page,
      // A blob worker resolves URLs against its blob: URL, so it gets the absolute upload URL.
      `const upload = JSON.stringify(location.origin + "/__selftest/upload");
       const source = "fetch(" + upload + ", { method: 'POST', body: 'from worker' });";
       new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));`,
    );
    await expect(expectNoUserDataRequests(page, click)).rejects.toThrow(
      /POST https:\/\/127\.0\.0\.1:8788\/__selftest\/upload .*: same-origin POST/,
    );
  });

  test("fails on a service worker and sees its POST", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Playwright reports service workers in Chromium only");
    await context.route("**/__selftest/sw.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `self.addEventListener("activate", () => fetch("/__selftest/upload", { method: "POST", body: "from sw" }));`,
      }),
    );
    const click = await openWithButton(
      page,
      `navigator.serviceWorker.register("/__selftest/sw.js", { scope: "/__selftest/" });`,
    );
    const failure = expectNoUserDataRequests(page, click);
    await expect(failure).rejects.toThrow(
      /upload \(fetch, from service worker\): same-origin POST/,
    );
    await expect(failure).rejects.toThrow(/registered service worker .*\/__selftest\//);
  });

  test("passes on same-origin GETs and the beacon script", async ({ page, beaconRequests }) => {
    const click = await openWithButton(
      page,
      `const img = new Image(); img.alt = ""; img.src = "/__selftest/pixel.png"; document.body.append(img);
       fetch("/__selftest/module.wasm");
       const s = document.createElement("script"); s.src = ${JSON.stringify(BEACON_SRC)}; document.head.append(s);`,
    );
    await expectNoUserDataRequests(page, click);
    expect(beaconRequests).toEqual([BEACON_SRC]);
  });

  test("fails when a request is still in flight after 5 s", async ({ page }) => {
    const click = await openWithButton(page, `fetch("/__selftest/hang").catch(() => {});`);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/__selftest/hang", async (route) => {
      await held;
      await route.fulfill({ status: 204 });
    });
    const failure = expectNoUserDataRequests(page, click);
    await expect(failure).rejects.toThrow(
      /expectNoUserDataRequests: page not quiet after 5000 ms: 1 request\(s\) in flight/,
    );
    await expect(failure).rejects.toThrow(
      /\n {2}GET https:\/\/127\.0\.0\.1:8788\/__selftest\/hang /,
    );
    release();
    await page.unrouteAll({ behavior: "wait" });
  });
});

test.describe("expectNoUserDataRequests: allowNavigation", () => {
  const target = "/__selftest/nav/?q=probe#p=1000";

  async function openStart(page: Page, targetScript = ""): Promise<void> {
    await serve(page, {
      "/__selftest/start/": { body: "" },
      "/__selftest/nav/": { body: targetScript && `<script>${targetScript}</script>` },
    });
    await page.goto("/__selftest/start/");
  }

  test("passes the document load of that URL, whatever its fragment", async ({ page }) => {
    await openStart(page);
    await expectNoUserDataRequests(page, () => page.goto("/__selftest/nav/?q=probe#p=2000"), {
      allowNavigation: target,
    });
  });

  test("fails other GETs with a query, the same URL included", async ({ page }) => {
    await openStart(
      page,
      `fetch("/__selftest/data?name=secret"); fetch(location.pathname + location.search);`,
    );
    const failure = expectNoUserDataRequests(page, () => page.goto(target), {
      allowNavigation: target,
    });
    await expect(failure).rejects.toThrow(
      /__selftest\/data\?name=secret \(fetch\): query string on a same-origin GET/,
    );
    await expect(failure).rejects.toThrow(
      /__selftest\/nav\/\?q=probe \(fetch\): query string on a same-origin GET/,
    );
  });

  test("fails the document load of a URL with another query", async ({ page }) => {
    await openStart(page);
    await expect(
      expectNoUserDataRequests(page, () => page.goto("/__selftest/nav/?q=other"), {
        allowNavigation: target,
      }),
    ).rejects.toThrow(/__selftest\/nav\/\?q=other \(document\): query string on a same-origin GET/);
  });
});

test.describe("expectNoUserDataRequests: RUM POST", () => {
  const rumPost = `fetch(${JSON.stringify(BEACON_RUM_URL)}, { method: "POST", body: JSON.stringify({ eventType: 1, location: location.origin + location.pathname, payload: document.body.dataset.payload ?? "" }) }).catch(() => {});`;

  test.beforeEach(async ({ context }) => {
    await context.route(`${BEACON_RUM_URL}**`, (route) => route.fulfill({ status: 204 }));
  });

  test("fails by default", async ({ page }) => {
    const click = await openWithButton(page, rumPost);
    await expect(expectNoUserDataRequests(page, click)).rejects.toThrow(
      /POST https:\/\/cloudflareinsights\.com\/cdn-cgi\/rum .*: cross-origin POST/,
    );
  });

  test("passes with allowRum when the body has no fragment or query", async ({ page }) => {
    const click = await openWithButton(page, rumPost, "/__selftest/rum/#p=1000&r=5");
    await expectNoUserDataRequests(page, click, { allowRum: true });
  });

  test("fails with allowRum when the body carries the fragment", async ({ page }) => {
    const click = await openWithButton(
      page,
      `document.body.dataset.payload = location.href; ${rumPost}`,
      "/__selftest/rum/#p=1000&r=5",
    );
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /RUM body carries the page fragment #p=1000&r=5/,
    );
  });

  test("fails with allowRum when the body carries the query", async ({ page }) => {
    const click = await openWithButton(
      page,
      `document.body.dataset.payload = location.search; ${rumPost}`,
      "/__selftest/rum/?q=secret",
    );
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /RUM body carries the page query \?q=secret/,
    );
  });

  test("fails with allowRum when the body carries the fragment without its #", async ({ page }) => {
    const click = await openWithButton(
      page,
      `document.body.dataset.payload = location.hash.slice(1); ${rumPost}`,
      "/__selftest/rum/#p=1000&r=5",
    );
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /RUM body carries the page fragment #p=1000&r=5/,
    );
  });

  test("fails with allowRum when the body carries the encodeURI fragment", async ({ page }) => {
    const click = await openWithButton(
      page,
      `document.body.dataset.payload = encodeURI(location.hash); ${rumPost}`,
      "/__selftest/rum/#name=a%20b",
    );
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /RUM body carries the page fragment #name=a%20b/,
    );
  });

  test("passes with allowRum on two RUM POSTs", async ({ page }) => {
    const click = await openWithButton(page, `${rumPost} ${rumPost}`);
    await expectNoUserDataRequests(page, click, { allowRum: true });
  });

  test("fails with allowRum on a third RUM POST", async ({ page }) => {
    const click = await openWithButton(page, `${rumPost} ${rumPost} ${rumPost}`);
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /3 RUM POSTs, at most 2 allowed/,
    );
  });

  // The beacon's web-vitals report: sendBeacon with a JSON Blob.
  const rumBeacon = `navigator.sendBeacon(${JSON.stringify(BEACON_RUM_URL)}, new Blob([JSON.stringify({ eventType: 3, location: location.origin + location.pathname, payload: document.body.dataset.payload ?? "" })], { type: "application/json" }));`;

  test("fails with allowRum on a body Playwright can't read", async ({ page, browserName }) => {
    test.skip(browserName !== "webkit", "only WebKit hides sendBeacon Blob bodies from Playwright");
    const click = await openWithButton(page, rumBeacon);
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /cdn-cgi\/rum \(beacon\): RUM body not readable by Playwright/,
    );
  });

  test("reads a sendBeacon Blob body and fails on its fragment", async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "WebKit hides sendBeacon Blob bodies from Playwright");
    const click = await openWithButton(
      page,
      `document.body.dataset.payload = location.hash; ${rumBeacon}`,
      "/__selftest/rum/#p=1000&r=5",
    );
    await expect(expectNoUserDataRequests(page, click, { allowRum: true })).rejects.toThrow(
      /RUM body carries the page fragment #p=1000&r=5/,
    );
  });
});

test.describe("expectNoWasmBeforeInteraction", () => {
  const PATH = "/__selftest/wasm/";
  const open = (page: Page, body: string) => serve(page, { [PATH]: { body } });

  test("fails on WebAssembly compile APIs at load", async ({ page }) => {
    await open(
      page,
      `<script>WebAssembly.compile(${WASM_BYTES}); new WebAssembly.Module(${WASM_BYTES});</script>`,
    );
    const failure = expectNoWasmBeforeInteraction(page, PATH);
    await expect(failure).rejects.toThrow(
      /WebAssembly\.compile in https:\/\/127\.0\.0\.1:8788\/__selftest\/wasm\//,
    );
    await expect(failure).rejects.toThrow(/new WebAssembly\.Module/);
  });

  test("fails on a .wasm URL and on an application/wasm response", async ({ page }) => {
    await open(
      page,
      `<script>fetch("/__selftest/module.wasm"); fetch("/__selftest/module.bin");</script>`,
    );
    const failure = expectNoWasmBeforeInteraction(page, PATH);
    await expect(failure).rejects.toThrow(/module\.wasm \(fetch\): \.wasm request/);
    await expect(failure).rejects.toThrow(/module\.bin \(application\/wasm\): WASM response/);
  });

  test("fails on a worker started at load", async ({ page }) => {
    await open(
      page,
      `<script>new Worker(URL.createObjectURL(new Blob([""], { type: "text/javascript" })));</script>`,
    );
    await expect(expectNoWasmBeforeInteraction(page, PATH)).rejects.toThrow(
      /worker started: blob:/,
    );
  });

  test("fails on WASM compiled when an element below the fold becomes visible", async ({
    page,
  }) => {
    await open(
      page,
      `<div style="height: 4000px"></div><p id="late">Late</p>
       <script>new IntersectionObserver((entries, observer) => { if (entries[0].isIntersecting) { observer.disconnect(); WebAssembly.compile(${WASM_BYTES}); } }).observe(document.getElementById("late"));</script>`,
    );
    await expect(expectNoWasmBeforeInteraction(page, PATH)).rejects.toThrow(/WebAssembly\.compile/);
  });

  test("passes when WASM compiles only on click", async ({ page }) => {
    await open(
      page,
      `<button type="button">Run</button><script>document.querySelector("button").onclick = () => WebAssembly.compile(${WASM_BYTES});</script>`,
    );
    await expectNoWasmBeforeInteraction(page, PATH);
  });
});

test.describe("expectNoAxeViolations", () => {
  const PATH = "/__selftest/axe/";
  const open = async (page: Page, body: string) => {
    await serve(page, { [PATH]: { body } });
    await page.goto(PATH);
  };

  test("fails on an image without alt text", async ({ page }) => {
    await open(page, `<img src="/__selftest/pixel.png">`);
    await expect(expectNoAxeViolations(page)).rejects.toThrow(
      /image-alt \[critical\] Images must have alternative text .*\n {2}img: Fix any of the following/,
    );
  });

  test("fails in legacy mode too", async ({ page }) => {
    await open(page, `<img src="/__selftest/pixel.png">`);
    await expect(expectNoAxeViolations(page, { legacy: true })).rejects.toThrow(/image-alt/);
  });

  test("passes on a clean page and ignores the Astro dev toolbar", async ({ page }) => {
    await open(
      page,
      `<p>Clean</p><astro-dev-toolbar><img src="/__selftest/pixel.png"></astro-dev-toolbar>`,
    );
    await expectNoAxeViolations(page);
  });
});

test.describe("collectCspViolations", () => {
  const PATH = "/__selftest/csp/";
  const IMAGE = `<img src="/__selftest/pixel.png" alt="">`;

  test("collects a report-only violation", async ({ page, cspViolations }) => {
    await serve(page, {
      [PATH]: { body: IMAGE, headers: { "Content-Security-Policy-Report-Only": "img-src 'none'" } },
    });
    await page.goto(PATH);
    await expect
      .poll(() => cspViolations)
      .toContainEqual(
        expect.objectContaining({
          disposition: "report",
          effectiveDirective: "img-src",
          blockedURI: "https://127.0.0.1:8788/__selftest/pixel.png",
        }),
      );
  });

  test("collects an enforced violation", async ({ page }) => {
    const violations = await collectCspViolations(page);
    await serve(page, {
      [PATH]: { body: IMAGE, headers: { "Content-Security-Policy": "img-src 'none'" } },
    });
    await page.goto(PATH);
    await expect
      .poll(() => violations)
      .toContainEqual(
        expect.objectContaining({ disposition: "enforce", effectiveDirective: "img-src" }),
      );
  });

  test("collects nothing on a page within its policy", async ({ page, cspViolations }) => {
    await serve(page, {
      [PATH]: { body: IMAGE, headers: { "Content-Security-Policy-Report-Only": "img-src 'self'" } },
    });
    await page.goto(PATH);
    await expect(page.locator("img")).toHaveJSProperty("complete", true);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(cspViolations).toEqual([]);
  });
});
