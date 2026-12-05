import { BEACON_SRC } from "../../src/scripts/analytics";
import { expect, test } from "./fixtures";

// Runs in the `dev-pages` project against `astro dev`: BaseLayout renders the analytics loader in
// production builds only (tests/e2e/layout.spec.ts covers the built page).
test("astro dev serves BaseLayout without the analytics loader", async ({
  page,
  beaconRequests,
}) => {
  await page.goto("/", { waitUntil: "load" });
  await expect(page.getByRole("banner")).toBeVisible();

  const srcs = await page
    .locator("script[src]")
    .evaluateAll((scripts) => scripts.map((script) => script.getAttribute("src") ?? ""));
  for (const src of srcs) {
    expect(src).not.toContain("Analytics.astro");
    expect(await (await page.request.get(src)).text(), src).not.toContain(BEACON_SRC);
  }
  expect(await page.content()).not.toContain(BEACON_SRC);
  expect(beaconRequests).toEqual([]);
});
