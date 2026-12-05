import { test as base } from "@playwright/test";
import { BEACON_SRC } from "../../src/scripts/analytics";

/**
 * Every e2e page gets the Cloudflare analytics beacon from a stub, so test runs never reach
 * Cloudflare or count as visits. `beaconRequests` records the stubbed requests.
 */
export const test = base.extend<{ beaconRequests: string[] }>({
  beaconRequests: [
    async ({ context }, use) => {
      const requests: string[] = [];
      await context.route(BEACON_SRC, async (route) => {
        requests.push(route.request().url());
        await route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
      });
      await use(requests);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
