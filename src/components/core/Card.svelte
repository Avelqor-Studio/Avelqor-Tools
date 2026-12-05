<!--
  Card: a non-interactive surface. `as` picks the element; a section or article
  should be named by its heading (pass aria-labelledby). The header snippet is a plain div,
  because a <header> outside sectioning content would become a banner landmark.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  interface Props extends Omit<HTMLAttributes<HTMLElement>, "class"> {
    as?: "div" | "section" | "article";
    padding?: "sm" | "md" | "lg";
    header?: Snippet;
    children?: Snippet;
    class?: string;
  }

  let { as = "div", padding = "md", header, children, class: className, ...rest }: Props = $props();
</script>

<svelte:element this={as} {...rest} class={["card", `card-pad-${padding}`, className]}>
  {#if header}<div class="card-header">{@render header()}</div>{/if}
  {@render children?.()}
</svelte:element>

<style>
  /* Repeats the order from index.css so this layer never lands first (see src/styles/index.css). */
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .card {
      color: var(--ink);
      background-color: var(--surface);
      background-image: var(--card-gradient);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
    }

    .card-pad-sm {
      padding: var(--space-4);
    }

    .card-pad-md {
      padding: var(--space-6);
    }

    .card-pad-lg {
      padding: var(--space-8);
    }

    .card-header {
      margin-block-end: var(--space-4);
      padding-block-end: var(--space-4);
      border-block-end: 1px solid var(--hairline);
    }
  }
</style>
