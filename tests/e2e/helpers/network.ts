import type { Page, Request } from "@playwright/test";
import { BEACON_SRC } from "../../../src/scripts/analytics";

/**
 * Cloudflare Web Analytics RUM endpoint. Observed on 2026-11-01 in local runs of the
 * analytics-spa.spec.ts setup (beacon.min.js js 2026.10.1, Chromium 156, WebKit 27.2, Firefox),
 * not taken from Cloudflare docs: one pageview POST per page load (`eventType` 1, XHR), plus one
 * web-vitals POST (`eventType` 3, `sendBeacon` with a JSON Blob) when the page is hidden or
 * unloads. WebKit sends that one on navigation away, headless Chromium only on visibilitychange.
 * Playwright can't read a `sendBeacon` Blob body in WebKit (`postData()` is null); Chromium and
 * Firefox expose it.
 */
export const BEACON_RUM_URL = "https://cloudflareinsights.com/cdn-cgi/rum";

// One action can cause at most the new page's pageview and the previous page's web-vitals report.
const MAX_RUM_POSTS = 2;
// A fragment or query is also matched without its "#"/"?" when at least this long: shorter ones
// ("#a") would match unrelated text.
const MIN_BARE_LENGTH = 8;

// After the action resolves, the page must stay quiet this long (no request in flight, none
// started) before the requests are checked, so late requests (timers, workers) are seen.
const QUIET_MS = 500;
const SETTLE_CAP_MS = 5000;

interface Recorded {
  readonly request: Request;
  /** The page URL when the request started: the fragment and query a RUM body must not carry. */
  readonly pageUrl: string;
}

interface Recorder {
  readonly requests: Recorded[];
  readonly sockets: string[];
  readonly workers: string[];
  settle(caller: string): Promise<void>;
  stop(): void;
}

/**
 * Records every request of the page's context: the page, its frames, dedicated workers and (in
 * Chromium) service workers, whose requests reach only the context events.
 */
function record(page: Page): Recorder {
  const context = page.context();
  const requests: Recorded[] = [];
  const sockets: string[] = [];
  const workers: string[] = [];
  const inFlight = new Set<Request>();
  let lastActivity = Date.now();
  const touch = () => {
    lastActivity = Date.now();
  };
  const onRequest = (request: Request) => {
    requests.push({ request, pageUrl: page.url() });
    inFlight.add(request);
    touch();
  };
  const onDone = (request: Request) => {
    inFlight.delete(request);
    touch();
  };
  const onSocket = (socket: { url(): string }) => {
    sockets.push(socket.url());
    touch();
  };
  const onWorker = (worker: { url(): string }) => {
    workers.push(worker.url());
    touch();
  };
  context.on("request", onRequest);
  context.on("requestfinished", onDone);
  context.on("requestfailed", onDone);
  context.on("serviceworker", onWorker);
  page.on("websocket", onSocket);
  page.on("worker", onWorker);
  return {
    requests,
    sockets,
    workers,
    async settle(caller) {
      // The window starts when the action resolves, not at the last request: a slow click would
      // otherwise use it up before a page timer fires. Beacon-type requests (`sendBeacon`) fire
      // `requestfinished` like any other in Chromium, WebKit and Firefox (checked 2026-11-01 with
      // routed RUM, page open and navigating away), so they get no exception here.
      touch();
      const deadline = Date.now() + SETTLE_CAP_MS;
      while (Date.now() < deadline) {
        if (inFlight.size === 0 && Date.now() - lastActivity >= QUIET_MS) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const pending = [...inFlight].map((request) => `\n  ${label(request)}`).join("");
      throw new Error(
        `${caller}: page not quiet after ${SETTLE_CAP_MS} ms: ${inFlight.size} request(s) in flight, last request activity ${Date.now() - lastActivity} ms ago${pending}`,
      );
    },
    stop() {
      context.off("request", onRequest);
      context.off("requestfinished", onDone);
      context.off("requestfailed", onDone);
      context.off("serviceworker", onWorker);
      page.off("websocket", onSocket);
      page.off("worker", onWorker);
    },
  };
}

function label(request: Request): string {
  const from = request.serviceWorker() ? ", from service worker" : "";
  return `${request.method()} ${request.url()} (${request.resourceType()}${from})`;
}

/** `part` as it can appear in a body: raw, JSON-escaped, percent-encoded once or twice. */
function encodings(part: string): string[] {
  const component = encodeURIComponent(part);
  return [
    part,
    JSON.stringify(part).slice(1, -1),
    component,
    encodeURI(part),
    encodeURIComponent(component),
  ];
}

/** Why a RUM body leaks the page's state, or null when it carries no fragment or query. */
function rumLeak(body: string, pageUrl: string): string | null {
  const { hash, search } = new URL(pageUrl);
  for (const [name, part] of [
    ["fragment", hash],
    ["query", search],
  ] as const) {
    if (part.length <= 1) continue;
    const forms = part.length - 1 >= MIN_BARE_LENGTH ? [part, part.slice(1)] : [part];
    if (forms.flatMap(encodings).some((form) => body.includes(form)))
      return `RUM body carries the page ${name} ${part}`;
  }
  try {
    const { location } = JSON.parse(body) as { location?: unknown };
    if (typeof location === "string" && /[?#]/.test(location))
      return `RUM body location has a query or fragment: ${location}`;
  } catch {
    // Not JSON: the raw checks above are all that apply.
  }
  return null;
}

interface Allowed {
  readonly rum: boolean;
  /** The allowed navigation's URL without its fragment, or null. */
  readonly navigation: string | null;
}

function isRumPost(request: Request): boolean {
  return request.method() === "POST" && request.url() === BEACON_RUM_URL;
}

function withoutFragment(url: URL): string {
  return url.href.slice(0, url.href.length - url.hash.length);
}

/** The page's own main-frame document load of exactly the allowed URL (fragment ignored). */
function isAllowedNavigation(request: Request, url: URL, page: Page, allowed: Allowed): boolean {
  return (
    allowed.navigation === withoutFragment(url) &&
    request.isNavigationRequest() &&
    request.resourceType() === "document" &&
    request.frame() === page.mainFrame()
  );
}

function problem(
  { request, pageUrl }: Recorded,
  page: Page,
  origin: string,
  allowed: Allowed,
): string | null {
  const url = new URL(request.url());
  if (url.protocol === "data:" || url.protocol === "blob:") return null;
  const method = request.method();
  if (url.origin === origin) {
    if (method !== "GET") return `same-origin ${method}`;
    if (!url.search || isAllowedNavigation(request, url, page, allowed)) return null;
    return "query string on a same-origin GET";
  }
  if (method === "GET" && url.href === BEACON_SRC) return null;
  if (allowed.rum && isRumPost(request)) {
    const body = request.postData();
    if (body === null) return "RUM body not readable by Playwright, so it can't be checked";
    return rumLeak(body, pageUrl);
  }
  return `cross-origin ${method}`;
}

/** Service workers the page's origin has registered (seen in every browser, unlike their traffic). */
async function serviceWorkerScopes(page: Page): Promise<string[]> {
  const scopes = await page.evaluate(async () =>
    "serviceWorker" in navigator
      ? (await navigator.serviceWorker.getRegistrations()).map((registration) => registration.scope)
      : [],
  );
  return [
    ...scopes,
    ...page
      .context()
      .serviceWorkers()
      .map((worker) => worker.url()),
  ];
}

/**
 * Runs `action` and fails if it, or anything it starts within the quiet window, makes a
 * request that could carry user data. Allowed: same-origin GET without a query string (static
 * assets, WASM; share state lives in the fragment, which is never sent), `data:`/`blob:` URLs and
 * the analytics beacon script. Anything else fails: other methods, other origins, WebSockets and
 * registered service workers (WebKit and Firefox don't report their requests).
 *
 * `allowRum` also allows up to two beacon RUM POSTs (a pageview and a web-vitals report), each
 * with a readable body that carries neither the page's fragment nor its query (raw or encoded).
 * Only a spec that runs the real beacon needs it (analytics-spa).
 *
 * `allowNavigation` allows the main-frame document GET of exactly that URL (origin, path and
 * query; the fragment is ignored), so an action can open a page with a query string. Any other
 * GET with a query still fails. Built site only: the dev server adds Vite query strings to module
 * URLs.
 */
export async function expectNoUserDataRequests(
  page: Page,
  action: () => Promise<unknown>,
  options: { readonly allowRum?: boolean; readonly allowNavigation?: string } = {},
): Promise<void> {
  const origin = new URL(page.url()).origin;
  if (origin === "null") throw new Error("expectNoUserDataRequests: navigate to the page first");
  const allowed: Allowed = {
    rum: options.allowRum ?? false,
    navigation:
      options.allowNavigation === undefined
        ? null
        : withoutFragment(new URL(options.allowNavigation, page.url())),
  };
  const recorder = record(page);
  try {
    await action();
    await recorder.settle("expectNoUserDataRequests");
  } finally {
    recorder.stop();
  }
  const problems = recorder.requests.flatMap((recorded) => {
    const reason = problem(recorded, page, origin, allowed);
    return reason ? [`${label(recorded.request)}: ${reason}`] : [];
  });
  const rumPosts = recorder.requests.filter(({ request }) => isRumPost(request)).length;
  if (allowed.rum && rumPosts > MAX_RUM_POSTS)
    problems.push(`${rumPosts} RUM POSTs, at most ${MAX_RUM_POSTS} allowed`);
  problems.push(...recorder.sockets.map((url) => `WebSocket ${url}`));
  problems.push(
    ...(await serviceWorkerScopes(page)).map((url) => `registered service worker ${url}`),
  );
  if (problems.length > 0)
    throw new Error(
      `expectNoUserDataRequests: ${problems.length} disallowed request(s)\n  ${problems.join("\n  ")}`,
    );
}

/**
 * Loads `path` and fails if WASM is fetched or compiled, or a worker starts, before any
 * user interaction (click, key, input, drop). Waits for load and hydration, scrolls through the
 * page so `client:visible` islands hydrate, then waits for the quiet window. Detection: `.wasm`
 * URLs, `application/wasm` responses and the `WebAssembly` compile/instantiate APIs (hooked in
 * every frame). Init scripts don't run in workers, so any worker at load fails: tool workers are
 * created on first use and a library can embed its WASM in a JS chunk.
 */
export async function expectNoWasmBeforeInteraction(page: Page, path: string): Promise<void> {
  const calls: string[] = [];
  await page.exposeBinding("__avqWasmCall", ({ frame }, api: string) => {
    calls.push(`${api} in ${frame.url()}`);
  });
  await page.addInitScript(() => {
    const report = (api: string) =>
      (window as unknown as { __avqWasmCall(api: string): void }).__avqWasmCall(api);
    const wasm = WebAssembly as unknown as Record<string, unknown>;
    for (const name of ["compile", "compileStreaming", "instantiate", "instantiateStreaming"]) {
      const original = wasm[name];
      if (typeof original !== "function") continue;
      wasm[name] = function (this: unknown, ...args: unknown[]) {
        report(`WebAssembly.${name}`);
        return original.apply(this, args);
      };
    }
    wasm["Module"] = new Proxy(WebAssembly.Module, {
      construct(target, args, newTarget) {
        report("new WebAssembly.Module");
        return Reflect.construct(target, args, newTarget);
      },
    });
  });

  const fetched: string[] = [];
  const onResponse = (response: { url(): string; headers(): Record<string, string> }) => {
    if ((response.headers()["content-type"] ?? "").includes("application/wasm"))
      fetched.push(`${response.url()} (application/wasm)`);
  };
  const recorder = record(page);
  page.context().on("response", onResponse);
  try {
    await page.goto(path);
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
        window.scrollTo({ top: y, behavior: "instant" });
        await frame();
        await frame();
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    await recorder.settle("expectNoWasmBeforeInteraction");
  } finally {
    recorder.stop();
    page.context().off("response", onResponse);
  }

  const problems = [
    ...recorder.requests
      .filter(({ request }) => new URL(request.url()).pathname.endsWith(".wasm"))
      .map(({ request }) => `${label(request)}: .wasm request`),
    ...fetched.map((url) => `${url}: WASM response`),
    ...calls,
    ...recorder.workers.map((url) => `worker started: ${url}`),
  ];
  if (problems.length > 0)
    throw new Error(
      `expectNoWasmBeforeInteraction: ${problems.length} load-time WASM signal(s) on ${path}\n  ${problems.join("\n  ")}`,
    );
}
