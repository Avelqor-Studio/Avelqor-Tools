<!--
  CategoryChip: a filter chip. With `href` it is a link (the no-JS form:
  it jumps to its section); otherwise a toggle button with aria-pressed. Selected chips are
  inverted (--selected fill, --on-selected text). Never a category color.
-->
<script lang="ts">
  interface Props {
    label: string;
    href?: string;
    pressed?: boolean;
    onclick?: () => void;
  }

  let { label, href, pressed = false, onclick }: Props = $props();
</script>

{#if href}
  <a class="chip" {href}>{label}</a>
{:else}
  <button type="button" class="chip" aria-pressed={pressed} {onclick}>{label}</button>
{/if}

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .chip {
      display: inline-flex;
      align-items: center;
      min-block-size: 36px;
      padding-inline: var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: 999px;
      color: var(--ink);
      background-color: var(--surface);
      font: inherit;
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-medium);
      text-decoration-line: none;
      cursor: pointer;
    }

    .chip:hover {
      border-color: var(--border-input);
    }

    .chip[aria-pressed="true"] {
      border-color: var(--selected);
      color: var(--on-selected);
      background-color: var(--selected);
      font-weight: var(--font-weight-semibold);
    }

    @media (forced-colors: active) {
      .chip[aria-pressed="true"] {
        forced-color-adjust: none;
        border-color: Highlight;
        color: HighlightText;
        background-color: Highlight;
      }
    }
  }
</style>
