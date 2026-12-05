<!--
  ToolCard: one live tool. `card` (Home): plate, name, one line and the
  category name. `row` (the tools directory): a compact row with the plate, name and one line. The
  whole card is the link's hit area; hover changes the border only. Sample fixtures carry a label.
  Static from .astro (no client JS); also rendered by the directory filter island.
-->
<script lang="ts">
  import type { CatalogTool } from "../../lib/catalog";
  import ToolIconPlate from "./ToolIconPlate.svelte";

  interface Props {
    tool: CatalogTool;
    variant?: "card" | "row";
    /** The heading level of the name inside its section. */
    headingLevel?: 2 | 3;
    /** The "Sample" label for fixture tools. */
    sampleLabel?: string;
  }

  let { tool, variant = "card", headingLevel = 3, sampleLabel = "Sample" }: Props = $props();
</script>

<article class="tool-card {variant}" data-tool={tool.id}>
  <ToolIconPlate category={tool.category} icon={tool.icon} tile={tool.tile} />
  <div class="text">
    <svelte:element this={`h${headingLevel}`} class="name">
      <a href={tool.path}>{tool.name}</a>
      {#if tool.sample}<span class="badge">{sampleLabel}</span>{/if}
    </svelte:element>
    <p class="summary">{tool.summary}</p>
    {#if variant === "card"}<p class="category">{tool.categoryName}</p>{/if}
  </div>
</article>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .tool-card {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      padding: var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    /* Hover changes the border only. */
    .tool-card:hover {
      border-color: var(--border-input);
    }

    .tool-card:has(a:focus-visible) {
      outline: var(--focus-ring-width) solid var(--focus);
      outline-offset: var(--focus-ring-offset);
    }

    .row {
      align-items: center;
    }

    .text {
      display: grid;
      gap: var(--space-1);
      min-inline-size: 0;
    }

    .name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-semibold);
      line-height: var(--line-height-heading);
    }

    a {
      color: var(--ink);
      text-decoration-line: none;
    }

    /* The link covers the card. */
    a::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: var(--r-panel);
    }

    a:focus-visible {
      outline: none;
    }

    .tool-card:hover a {
      text-decoration-line: underline;
    }

    .badge {
      padding: 0 var(--space-2);
      border: 1px solid var(--hairline);
      border-radius: 999px;
      font-size: 0.6875rem;
      font-weight: var(--font-weight-semibold);
      color: var(--muted);
    }

    .summary,
    .category {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    @media (forced-colors: active) {
      .tool-card:has(a:focus-visible) {
        outline-color: Highlight;
      }
    }
  }
</style>
