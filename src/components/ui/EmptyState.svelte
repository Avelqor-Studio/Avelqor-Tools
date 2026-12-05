<!--
  EmptyState: a short title, one sentence and an optional action, for a list with nothing
  to show (a search with no match). Server-rendered from .astro, or used inside an island. No icon.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    text: string;
    /** The heading level inside its section. */
    level?: 2 | 3;
    action?: Snippet;
  }

  let { title, text, level = 2, action }: Props = $props();
</script>

<div class="empty-state">
  <svelte:element this={`h${level}`} class="title">{title}</svelte:element>
  <p class="text">{text}</p>
  {#if action}
    <div class="action">{@render action()}</div>
  {/if}
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .empty-state {
      display: grid;
      justify-items: start;
      gap: var(--space-2);
      padding: var(--space-8) var(--space-6);
      border: 1px dashed var(--border-input);
      border-radius: var(--r-panel);
    }

    .title {
      font-size: var(--font-size-lg);
    }

    .text {
      color: var(--muted);
    }

    .action {
      margin-block-start: var(--space-2);
    }
  }
</style>
