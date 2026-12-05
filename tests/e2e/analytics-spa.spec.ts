/// <reference types="node" />
import type { Page, Request } from "@playwright/test";
import { BEACON_SRC } from "../../src/scripts/analytics";
import { expect, test } from "./fixtures";
import { fetchBeacon, RUM_HOST } from "./helpers/beacon";
import { expectNoUserDataRequests } from "./helpers/network";

// The real Cloudflare beacon on the built site: URL fragment sync must not send soft
// pageviews. Only the beacon script comes from Cloudflare; every RUM request is answered
// here with 204, and a RUM request that bypasses the route fails the test.

const CONTROL_PATH = "/__beacon-spa-control/";
// Long enough for the beacon to react: the control page's soft pageview arrives within ~50 ms.
const SETTLE_MS = 1500;

interface Rum {
  /** Every RUM request the route answered, in order. */
  readonly requests: Request[];
  /** Locations of the pageview payloads (`eventType` 1) among them. */
  pageviews(): string[];
}

function pageviewLocation(request: Request): string | null {
  try {
    const payload: unknown = JSON.parse(request.postData() ?? "");
    if (typeof payload !== "object" || payload === null) return null;
    const { eventType, location } = payload as { eventType?: unknown; location?: unknown };
    return eventType === 1 && typeof location === "string" ? location : null;
  } catch {
    return null;
  }
}

const it = test.extend<{ rum: Rum }>({
  rum: async ({ context }, use) => {
    let beacon: string;
    try {
      beacon = await fetchBeacon();
    } catch (error) {
      const cause = error instanceof Error && error.cause ? ` (${String(error.cause)})` : "";
      const reason = `Cloudflare beacon unreachable at ${BEACON_SRC}: ${String(error)}${cause}`;
      if (process.env["CI"]) throw new Error(reason, { cause: error });
      test.skip(true, reason);
      return;
    }
    // Registered after the fixtures.ts stub, so this route answers the beacon URL first.
    await context.route(BEACON_SRC, (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body: beacon }),
    );

    const requests: Request[] = [];
    const seen: Request[] = [];
    await context.route(`https://${RUM_HOST}/**`, (route) => {
      requests.push(route.request());
      return route.fulfill({ status: 204 });
    });
    context.on("request", (request) => {
      if (new URL(request.url()).hostname === RUM_HOST) seen.push(request);
    });

    await use({
      requests,
      pageviews: () => requests.map(pageviewLocation).filter((url) => url !== null),
    });

    const escaped = seen.filter((request) => !requests.includes(request)).map((r) => r.url());
    expect(escaped, "RUM requests that bypassed the local route").toEqual([]);
  },
});

/** Waits for the load pageview, then lets the beacon go quiet. */
async function loadAndSettle(page: Page, rum: Rum, path: string): Promise<number> {
  await page.goto(path);
  await expect.poll(() => rum.pageviews()).toEqual([new URL(path, page.url()).href]);
  await page.waitForTimeout(SETTLE_MS);
  expect(rum.pageviews()).toHaveLength(1);
  return rum.requests.length;
}

async function replaceHashThreeTimes(page: Page): Promise<void> {
  for (const hash of ["#p=1000", "#p=2000&r=5", "#p=3000&r=5&y=10"])
    await page.evaluate((next) => history.replaceState(null, "", next), hash);
}

it("sends one pageview on load and none when replaceState changes the hash", async ({
  page,
  rum,
}) => {
  const afterLoad = await loadAndSettle(page, rum, "/");

  await replaceHashThreeTimes(page);
  await page.waitForTimeout(SETTLE_MS);
  expect(rum.requests.length, "RUM requests after the hash changes").toBe(afterLoad);

  // A full document load still counts.
  await page.reload();
  await expect.poll(() => rum.pageviews()).toHaveLength(2);
});

it("control: the same beacon without spa: false counts each hash change", async ({ page, rum }) => {
  await page.route(`**${CONTROL_PATH}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><title>Control</title><p>Control page</p><script defer src="${BEACON_SRC}" data-cf-beacon='{"token":"control"}'></script></html>`,
    }),
  );
  const afterLoad = await loadAndSettle(page, rum, CONTROL_PATH);

  await replaceHashThreeTimes(page);
  await expect.poll(() => rum.requests.length).toBeGreaterThan(afterLoad);
  await expect.poll(() => rum.pageviews().length).toBeGreaterThan(1);
});

// No RUM payload carries the page's query or fragment (share-link state) or a
// referrer's query. The probe strings are unique, so a match in any field points at a leak, and
// they are lowercase letters only, so percent-encoding (once or twice) and JSON escaping leave
// them unchanged: a plain match covers the encoded forms too.
const QUERY_PROBE = "avqqueryprobe";
const FRAGMENT_PROBE = "avqfragprobe";
const REFERRER_PROBE = "avqrefprobe";
const START_PATH = "/__beacon-probe-start/";
const PROBE_PATH = `/?q=${QUERY_PROBE}#p=1000&r=5&t=${FRAGMENT_PROBE}`;
const LEAK_NEEDLES = [QUERY_PROBE, FRAGMENT_PROBE, REFERRER_PROBE];

/**
 * Test-only init script: keeps a copy of every body the beacon hands to sendBeacon or XHR, because
 * Playwright can't read sendBeacon Blob bodies in WebKit.
 */
function captureRumBodies(): void {
  const bodies: string[] = [];
  (window as unknown as { __rumBodies: string[] }).__rumBodies = bodies;
  const keep = (url: unknown, body: unknown) => {
    if (!String(url).includes("cloudflareinsights.com")) return;
    if (body instanceof Blob) void body.text().then((text) => bodies.push(text));
    else bodies.push(String(body));
  };
  const sendBeacon = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (url, data) => {
    keep(url, data);
    return sendBeacon(url, data);
  };
  const urls = new WeakMap<XMLHttpRequest, string>();
  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    urls.set(this, String(args[1]));
    return (open as (...args: unknown[]) => void).apply(this, args);
  } as typeof open;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body) {
    keep(urls.get(this), body);
    return send.call(this, body);
  };
}

const capturedBodies = (page: Page) =>
  page.evaluate(() => (window as unknown as { __rumBodies: string[] }).__rumBodies);

/** Every key and string value of a JSON body with its path; the raw body if it isn't JSON. */
function fields(body: string): [path: string, text: string][] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [["(raw body)", body]];
  }
  const walk = (value: unknown, path: string): [string, string][] => {
    if (typeof value === "string") return [[path, value]];
    if (typeof value !== "object" || value === null) return [];
    return Object.entries(value).flatMap(([key, child]) => [
      [`${path}.${key} (key)`, key] as [string, string],
      ...walk(child, `${path}.${key}`),
    ]);
  };
  return walk(parsed, "body");
}

function leaks(source: string, body: string): string[] {
  return fields(body).flatMap(([path, text]) =>
    LEAK_NEEDLES.filter((needle) => text.includes(needle)).map(
      (needle) => `${source} ${path}: ${needle}`,
    ),
  );
}

it("no RUM payload carries the page's query, fragment or referrer query", async ({ page, rum }) => {
  await page.addInitScript(captureRumBodies);
  await page.route(
    (url) => url.pathname === START_PATH,
    (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="en"><title>Probe start</title><a href="${PROBE_PATH}">Open probe</a></html>`,
      }),
  );
  await page.goto(`${START_PATH}?q=${REFERRER_PROBE}`);

  // Load: exactly one pageview, nothing else that could carry user data.
  await expectNoUserDataRequests(
    page,
    async () => {
      await page.getByRole("link", { name: "Open probe" }).click();
      await expect.poll(() => rum.pageviews()).toHaveLength(1);
    },
    { allowRum: true, allowNavigation: PROBE_PATH },
  );
  expect(rum.requests).toHaveLength(1);
  // The beacon had the probes in reach: query and fragment in location, a query in the referrer.
  expect(await page.evaluate(() => [location.search, location.hash, document.referrer])).toEqual([
    `?q=${QUERY_PROBE}`,
    `#p=1000&r=5&t=${FRAGMENT_PROBE}`,
    expect.stringContaining(`?q=${REFERRER_PROBE}`),
  ]);

  // The web-vitals report the beacon sends when the page is hidden, with an interaction recorded.
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("Tab");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
  });
  await expect.poll(() => rum.requests.length).toBe(2);
  await expect.poll(() => capturedBodies(page).then((bodies) => bodies.length)).toBe(2);

  // Every RUM request was also seen in the page, so no body escapes the check.
  const bodies = await capturedBodies(page);
  const eventTypes = bodies.map((body) => (JSON.parse(body) as { eventType?: unknown }).eventType);
  expect(eventTypes.toSorted()).toEqual([1, 3]);
  expect([
    ...rum.requests.flatMap((request) => leaks("RUM URL", JSON.stringify(request.url()))),
    ...rum.requests.flatMap((request) => leaks("network", request.postData() ?? "{}")),
    ...bodies.flatMap((body) => leaks("page", body)),
  ]).toEqual([]);
});
