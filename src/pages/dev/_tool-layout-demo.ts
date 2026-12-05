// Demo data for the ToolLayout and HubLayout fixtures (/dev/tool-layout/, /dev/hub-layout/, dev
// only): the demo tool's content with its placeholders filled (as a route does), its own registry,
// the summaries of the tools it links to and the demo finance hub's content.
import type { ToolSummaries } from "../../components/layout/tool-links";
import { type Locale, localeHomes } from "../../i18n";
import {
  type CategoryData,
  categorySchema,
  type ToolData,
  toolSchema,
} from "../../lib/content/schemas";
import { resolveToolData } from "../../lib/content/worked-example";
import { createSiteContext, type SiteContext } from "../../lib/site";
import { createRegistry, type Registry } from "../../tools/registry";
import { demoTargets, demoTool } from "./_tool-layout-tools";

export { demoTool };

// Parsed with the real schema, so the fixture breaks when the frontmatter rules change.
const content: ToolData = toolSchema.parse({
  title: "Demo savings calculator",
  description:
    "A demo tool page for the layout fixture. It doubles an amount so every section of the tool page template has something to show.",
  h1: "Demo savings calculator",
  subtitle: "Shows an amount doubled, to preview the tool page layout.",
  primaryKeyword: "demo savings calculator",
  directAnswer:
    "This demo page shows every section of the tool page template in its fixed order. The tool above takes one amount and shows it doubled, so {{example.amount}} becomes {{result.doubled}}. The sections below it show the next step, the ad position, the method, the worked example, the questions and the related tools.",
  example: { amount: 1000 },
  workedExample: {
    inputs: [{ label: "Amount", value: "{{example.amount}}" }],
    results: [{ label: "Doubled", value: "{{result.doubled}}" }],
  },
  faq: [
    {
      q: "What does this demo tool do?",
      a: "It doubles the amount you enter: {{example.amount}} becomes {{result.doubled}}.",
    },
    { q: "Is this page published?", a: "No. It exists only on the development server." },
    { q: "Why does it have a notice?", a: "It is in the finance hub, which shows one." },
    { q: "Where do these answers come from?", a: "From the demo fixture, not real content." },
  ],
  updated: "2026-11-01",
});

export const demoData = resolveToolData(demoTool, content, "en");

export const demoRegistry = createRegistry(
  Object.fromEntries(
    [demoTool, ...demoTargets].map((tool) => [`./${tool.id}/tool.ts`, { default: tool }]),
  ),
);

export const demoSummaries: ToolSummaries = new Map([
  ["demo-loan", { h1: "Demo loan calculator", subtitle: "Shows the monthly payment of a loan." }],
  ["demo-budget", { h1: "Demo budget planner", subtitle: "Splits a monthly income into budgets." }],
  ["demo-goal", { h1: "Demo savings goal", subtitle: "Shows how long a savings goal takes." }],
  ["demo-later", { h1: "Demo later tool", subtitle: "Ships in a later release." }],
]);

/** The demo finance hub's frontmatter; its intro is in the fixtures. */
export const demoHubData: CategoryData = categorySchema.parse({
  title: "Demo finance calculators",
  description:
    "A demo hub page for the layout fixture. It lists the live demo tools of the finance hub, each with its one-line subtitle.",
  h1: "Demo finance calculators",
  updated: "2026-11-01",
});

/** Every demo tool the hub lists, the demo tool itself included. */
export const demoHubSummaries: ToolSummaries = new Map([
  ["demo-tool", { h1: demoData.h1, subtitle: demoData.subtitle }],
  ...demoSummaries,
]);

/**
 * The site context of the demo registry, for component tests and fixtures: its live tools (named
 * from the demo summaries), its hubs, Licenses as the one published page, no blog.
 */
export function demoSite(locale: Locale = "en", registry: Registry = demoRegistry): SiteContext {
  const summaries = new Map([...demoSummaries, ...demoHubSummaries]);
  const texts = new Map(
    registry.liveTools.flatMap((tool) => {
      const summary = summaries.get(tool.id);
      return summary && tool.slugs[locale] !== undefined
        ? [[tool.id, { h1: summary.h1, subtitle: summary.subtitle, primaryKeyword: summary.h1 }]]
        : [];
    }),
  );
  return createSiteContext({
    locale,
    registry,
    texts,
    pages: new Map([["licenses", new Set<Locale>(["en"])]]),
    blog: false,
    homes: localeHomes,
  });
}
