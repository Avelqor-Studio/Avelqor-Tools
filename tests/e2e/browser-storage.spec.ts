/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { THEME_STORAGE_KEY } from "../../src/config/theme";
import { BEACON_SRC } from "../../src/scripts/analytics";
import { expect, test } from "./fixtures";
import { fetchBeacon, RUM_HOST } from "./helpers/beacon";

// The Cookies page (src/content/pages/cookies/en.md) and the Privacy Policy say the site sets no
// cookies and keeps one item in the browser: `avelqor-theme` in localStorage, only after the visitor
// picks Light or Dark. This keeps that true on tool pages while the real Cloudflare beacon script
// runs (its reports are answered here with 204, so nothing reaches Cloudflare): no cookie on any
// domain, nothing in sessionStorage, IndexedDB or the Cache API, and no localStorage key besides
// the theme.

interface Stored {
  readonly cookies: string[];
  readonly local: string[];
  readonly session: string[];
  readonly databases: string[];
  readonly caches: string[];
}

const NOTHING: Stored = { cookies: [], local: [], session: [], databases: [], caches: [] };

const it = test.extend<{ rumRequests: string[] }>({
  rumRequests: async ({ context }, use) => {
    let beacon: string;
    try {
      beacon = await fetchBeacon();
    } catch (error) {
      const reason = `Cloudflare beacon unreachable at ${BEACON_SRC}: ${String(error)}`;
      if (process.env["CI"]) throw new Error(reason, { cause: error });
      test.skip(true, reason);
      return;
    }
    // Registered after the fixtures.ts stub, so this route answers the beacon URL first.
    await context.route(BEACON_SRC, (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body: beacon }),
    );
    const requests: string[] = [];
    await context.route(`https://${RUM_HOST}/**`, (route) => {
      requests.push(route.request().url());
      return route.fulfill({ status: 204 });
    });
    await use(requests);
  },
});

async function stored(page: Page, context: BrowserContext): Promise<Stored> {
  const cookies = (await context.cookies()).map((cookie) => `${cookie.domain} ${cookie.name}`);
  const inPage = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).map((database) => database.name ?? "(unnamed)"),
    caches: await caches.keys(),
  }));
  return { cookies, ...inPage };
}

/** Opens `path` and waits until the beacon has sent its pageview. */
async function openWithBeacon(page: Page, rumRequests: string[], path: string): Promise<void> {
  await page.goto(path);
  await expect.poll(() => rumRequests.length, { message: "beacon pageview" }).toBeGreaterThan(0);
}

it("a calculator page stores nothing but the theme choice, and no cookie", async ({
  page,
  context,
  rumRequests,
}) => {
  await openWithBeacon(page, rumRequests, "/compound-interest-calculator/#p=1000&r=5");
  await page.getByLabel("Initial deposit").fill("5000");
  await page.getByLabel("Monthly contribution").fill("200");
  expect(await stored(page, context)).toEqual(NOTHING);

  const theme = page.locator("footer fieldset[data-theme-toggle]");
  await theme.getByRole("radio", { name: "Dark", exact: true }).check();
  await page.reload();
  await expect.poll(() => rumRequests.length).toBeGreaterThan(1);
  expect(await stored(page, context)).toEqual({ ...NOTHING, local: [THEME_STORAGE_KEY] });

  await theme.getByRole("radio", { name: "System", exact: true }).check();
  expect(await stored(page, context)).toEqual(NOTHING);
});

it("the EXIF remover stores nothing while it checks and cleans a file", async ({
  page,
  context,
  rumRequests,
}) => {
  await openWithBeacon(page, rumRequests, "/exif-remover/");
  const image = readFileSync(
    new URL("../fixtures/images/synthetic/jpeg-c2pa.jpg", import.meta.url),
  );
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: image });
  const announcer = page.locator("[data-announcer]");
  await expect(announcer).toHaveText("Checked 1 file.");
  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(announcer).toHaveText("Cleaned and verified 1 file.");
  expect(await stored(page, context)).toEqual(NOTHING);
});
