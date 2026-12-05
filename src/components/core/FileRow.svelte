<!--
  One file in an image tool's list: the name, its size while
  `size` is given, a Remove button whose accessible name starts with its visible label (WCAG 2.5.3),
  and the tool's body below. The body uses these classes, styled here:
  - `file-status`, `file-note`: muted small text;
  - `file-result`: a stack for the outcome, its notes and its download;
  - `file-ok` / `file-error`: an icon and a line, in the success or danger color.
  Notes are tied to the row through `describedBy`. Used by the image resizer, the EXIF remover and
  the image converters.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "./Button.svelte";
  import { formatBytes } from "./dropzone";
  import type { Locale } from "../../i18n";

  interface Props {
    name: string;
    /** Bytes shown beside the name; null hides it (once the result line shows the sizes). */
    size: number | null;
    locale: Locale;
    removeLabel: string;
    /** Id of the Remove button, so the island can move focus to it. */
    removeId: string;
    onremove: () => void;
    /** Space-separated ids of the row's notes (aria-describedby). */
    describedBy?: string | undefined;
    children: Snippet;
  }

  let { name, size, locale, removeLabel, removeId, onremove, describedBy, children }: Props =
    $props();

  const uid = $props.id();
  const nameId = `${uid}-name`;
</script>

<li class="file-row" aria-labelledby={nameId} aria-describedby={describedBy || undefined}>
  <div class="head">
    <h3 class="name" id={nameId}><bdi>{name}</bdi></h3>
    {#if size !== null}
      <span class="size">{formatBytes(size, locale)}</span>
    {/if}
    <Button id={removeId} variant="ghost" size="sm" onclick={onremove}
      >{removeLabel}<span class="visually-hidden">{" "}<bdi>{name}</bdi></span></Button
    >
  </div>
  {@render children()}
</li>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .file-row {
      display: grid;
      gap: var(--space-3);
      min-inline-size: 0;
      padding: var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2) var(--space-3);
      min-inline-size: 0;
    }

    .name {
      flex: 1 1 12rem;
      min-inline-size: 0;
      margin: 0;
      overflow-wrap: anywhere;
      font-size: var(--font-size-md);
    }

    .size,
    .file-row :global(.file-note),
    .file-row :global(.file-status) {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .file-row :global(.file-result) {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
    }

    .file-row :global(p) {
      margin: 0;
    }

    .file-row :global(.file-ok),
    .file-row :global(.file-error) {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
    }

    .file-row :global(.file-ok) {
      font-weight: var(--font-weight-medium);
      color: var(--success);
    }

    .file-row :global(.file-error) {
      color: var(--danger);
    }

    .file-row :global(.file-error a) {
      color: inherit;
    }

    .file-row :global(.file-ok svg),
    .file-row :global(.file-error svg) {
      flex: none;
    }

    .file-row :global(.file-result > .btn) {
      justify-self: start;
    }

    .file-row :global(.visually-hidden) {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
