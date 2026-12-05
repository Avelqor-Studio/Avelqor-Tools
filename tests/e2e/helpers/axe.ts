import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

interface AxeOptions {
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
  readonly disableRules?: readonly string[];
  /**
   * One axe.run() in the page instead of a run per frame merged in a blank page. Faster on
   * frame-heavy pages (dev-components.spec.ts), but it skips cross-origin frames (ads).
   */
  readonly legacy?: boolean;
  /** Also run `target-size` (WCAG 2.5.8, 24 × 24 CSS px), which axe's default set leaves off. */
  readonly targetSize?: boolean;
}

/**
 * Fails with one line per violation and per node. axe's default rule set (no tag filter),
 * as every spec has used so far; the Astro dev toolbar is always excluded.
 */
export async function expectNoAxeViolations(page: Page, options: AxeOptions = {}): Promise<void> {
  const builder = new AxeBuilder({ page })
    .exclude("astro-dev-toolbar")
    .options({
      resultTypes: ["violations"],
      ...(options.targetSize ? { rules: { "target-size": { enabled: true } } } : {}),
    })
    .setLegacyMode(options.legacy ?? false);
  for (const selector of options.include ?? []) builder.include(selector);
  for (const selector of options.exclude ?? []) builder.exclude(selector);
  if (options.disableRules?.length) builder.disableRules([...options.disableRules]);

  const { violations } = await builder.analyze();
  if (violations.length === 0) return;
  const lines = violations.flatMap((violation) => [
    `${violation.id} [${violation.impact ?? "unknown"}] ${violation.help} (${violation.helpUrl})`,
    ...violation.nodes.map((node) => {
      const summary = (node.failureSummary ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
      return `  ${node.target.map(String).join(" >>> ")}: ${summary}`;
    }),
  ]);
  throw new Error(
    `expectNoAxeViolations: ${violations.length} violation(s) on ${page.url()}\n${lines.join("\n")}`,
  );
}
