<!--
  A category's supplied tile (src/tool-icons), decorative and always beside the
  category's name. Renders nothing for a category without a supplied tile (developer, text): its
  color never appears without its icon. Never mirrored. Static from .astro (no
  client JS); also used inside the directory filter island.
-->
<script lang="ts">
  import { CATEGORY_TILES, tileMarkup } from "../../tool-icons";
  import type { CategoryId } from "../../tools/types";

  interface Props {
    category: CategoryId;
    /** px: 24 in lists and headings, 32 on cards, 44 beside a page's h1 (RULES.md). */
    size: 24 | 32 | 44;
  }

  let { category, size }: Props = $props();
  const svg = $derived(CATEGORY_TILES[category]);
</script>

{#if svg}
  <!-- Safe: the supplied SVG file, checked against its RULES.md. -->
  <span class="category-tile">{@html tileMarkup(svg, size)}</span>
{/if}

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .category-tile {
      display: inline-flex;
      flex-shrink: 0;
    }
  }
</style>
