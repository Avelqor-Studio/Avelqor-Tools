<!--
  A tool's icon: the supplied tool tile (src/tool-icons) when the
  tool has one, else the fallback, its 24 px glyph on its category plate. The one place category
  colors appear, always beside the tool's name. Decorative: aria-hidden. Never mirrored.
  Static from .astro (no client JS); also used inside the directory filter island.
-->
<script lang="ts">
  import { TOOL_TILES, type ToolTileName, tileMarkup } from "../../tool-icons";
  import { TOOL_ICONS, type ToolIconName } from "../../tools/icons";
  import type { CategoryId } from "../../tools/types";
  import Icon from "../core/Icon.svelte";

  interface Props {
    category: CategoryId;
    icon: ToolIconName;
    tile?: ToolTileName | undefined;
    size?: "sm" | "md";
  }

  let { category, icon, tile, size = "md" }: Props = $props();
  // The plate box is unchanged from the fallback (40 / 28 px), so a tile never moves the layout.
  const markup = $derived(tile ? tileMarkup(TOOL_TILES[tile], size === "sm" ? 28 : 40) : "");
</script>

{#if tile}
  <!-- Safe: the supplied SVG file, checked against its RULES.md. -->
  <span class="tile {size}">{@html markup}</span>
{:else}
  <!-- The category picks its tokens through data-category and the rules below, never a style
     attribute: the enforced CSP blocks inline style attributes. -->
  <span class="plate {size}" data-category={category} aria-hidden="true">
    <Icon icon={TOOL_ICONS[icon]} size={size === "sm" ? 16 : 20} />
  </span>
{/if}

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .tile {
      display: inline-flex;
      flex-shrink: 0;
    }

    .plate {
      display: inline-grid;
      flex-shrink: 0;
      place-items: center;
      inline-size: 2.5rem;
      block-size: 2.5rem;
      border-radius: var(--r-panel);
      color: var(--plate-icon);
      background-color: var(--plate-bg);
    }

    /* The category's tokens (categoryColor() in src/tools/registry.ts), one rule per category. */
    .plate[data-category="finance"] {
      --plate-icon: var(--cat-finance-icon);
      --plate-bg: var(--cat-finance-bg);
    }

    .plate[data-category="business"] {
      --plate-icon: var(--cat-business-icon);
      --plate-bg: var(--cat-business-bg);
    }

    .plate[data-category="image"] {
      --plate-icon: var(--cat-image-icon);
      --plate-bg: var(--cat-image-bg);
    }

    .plate[data-category="qr"] {
      --plate-icon: var(--cat-qr-icon);
      --plate-bg: var(--cat-qr-bg);
    }

    .plate[data-category="developer"] {
      --plate-icon: var(--cat-developer-icon);
      --plate-bg: var(--cat-developer-bg);
    }

    .plate[data-category="text"] {
      --plate-icon: var(--cat-text-icon);
      --plate-bg: var(--cat-text-bg);
    }

    .plate[data-category="pdf"] {
      --plate-icon: var(--cat-pdf-icon);
      --plate-bg: var(--cat-pdf-bg);
    }

    .plate[data-category="time"] {
      --plate-icon: var(--cat-time-icon);
      --plate-bg: var(--cat-time-bg);
    }

    .plate[data-category="school"] {
      --plate-icon: var(--cat-school-icon);
      --plate-bg: var(--cat-school-bg);
    }

    .plate.sm {
      inline-size: 1.75rem;
      block-size: 1.75rem;
      border-radius: var(--r-control);
    }

    @media (forced-colors: active) {
      .plate {
        border: 1px solid CanvasText;
      }
    }
  }
</style>
