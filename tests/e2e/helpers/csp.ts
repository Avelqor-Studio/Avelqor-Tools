import type { Page } from "@playwright/test";

export interface CspViolation {
  /** `report` under Content-Security-Policy-Report-Only (before the policy was enforced), `enforce` after. */
  readonly disposition: string;
  readonly effectiveDirective: string;
  readonly violatedDirective: string;
  readonly blockedURI: string;
  readonly sourceFile: string;
  readonly lineNumber: number;
  readonly sample: string;
  readonly documentURI: string;
}

/**
 * Returns a live array of every `securitypolicyviolation` in the page's documents and
 * frames, enforced and report-only. Call before navigating. Events arrive asynchronously, so wait
 * with `expect.poll` or assert after the page has settled. Violations inside workers don't reach
 * the document and are not collected.
 */
export async function collectCspViolations(page: Page): Promise<CspViolation[]> {
  const violations: CspViolation[] = [];
  await page.exposeBinding("__avqCspViolation", (_source, violation: CspViolation) => {
    violations.push(violation);
  });
  await page.addInitScript(() => {
    const report = (window as unknown as { __avqCspViolation(v: CspViolation): void })
      .__avqCspViolation;
    document.addEventListener(
      "securitypolicyviolation",
      (event) =>
        report({
          disposition: event.disposition,
          effectiveDirective: event.effectiveDirective,
          violatedDirective: event.violatedDirective,
          blockedURI: event.blockedURI,
          sourceFile: event.sourceFile,
          lineNumber: event.lineNumber,
          sample: event.sample,
          documentURI: event.documentURI,
        }),
      { capture: true },
    );
  });
  return violations;
}
