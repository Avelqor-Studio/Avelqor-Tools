/// <reference types="node" />
import { BEACON_SRC } from "../../../src/scripts/analytics";

/** The host the Cloudflare beacon sends its RUM reports to. */
export const RUM_HOST = "cloudflareinsights.com";

/**
 * The current Cloudflare beacon script, fetched in Node (two attempts). Specs serve it to the page
 * from a route, so the real script runs while its reports are answered locally.
 */
export async function fetchBeacon(): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(BEACON_SRC);
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      return await response.text();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
