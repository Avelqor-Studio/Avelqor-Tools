import { test as base } from "../fixtures";
import { type CspViolation, collectCspViolations } from "./csp";

/**
 * The e2e base test (beacon stub) plus `cspViolations`, collected from before the first
 * navigation: the collector's init script must be registered before `goto`, and a fixture makes
 * that ordering impossible to forget. Specs assert on it themselves.
 */
export const test = base.extend<{ cspViolations: CspViolation[] }>({
  cspViolations: async ({ page }, use) => {
    await use(await collectCspViolations(page));
  },
});

export { expect } from "../fixtures";
