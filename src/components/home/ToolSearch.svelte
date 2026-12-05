<!--
  Home tool search. A search form that, without JavaScript, submits to the tools
  directory (`?q=`), where the full grouped list renders. Hydrated, it filters the build-time index
  (src/lib/search) as you type, accent- and case-insensitive, and lists the matching tools below
  the field with a polite count; an empty result shows an empty state with a link to every tool.
  Keyboard: ArrowDown moves from the field into the results, ArrowUp/ArrowDown between them, Enter
  opens one; Enter in the field opens the first match; Escape clears the field. "/" focuses it
  (src/scripts/header.ts, via data-search-primary). Nothing typed here is sent anywhere.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { filterEntries, type SearchEntry } from "../../lib/search";

  interface Labels {
    readonly label: string;
    readonly submit: string;
    readonly none: string;
    readonly one: string;
    readonly other: string;
    readonly emptyTitle: string;
    readonly emptyText: string;
    readonly browse: string;
  }

  interface Props {
    entries: readonly SearchEntry[];
    labels: Labels;
    /** The tools directory, where the form goes without JavaScript. */
    action: string;
  }

  let { entries, labels, action }: Props = $props();

  let query = $state("");
  let input: HTMLInputElement | undefined = $state();
  let list: HTMLUListElement | undefined = $state();

  const active = $derived(query.trim() !== "");
  const results = $derived(active ? filterEntries(entries, query) : []);
  const status = $derived(
    !active
      ? ""
      : results.length === 0
        ? labels.none
        : results.length === 1
          ? labels.one
          : labels.other.replace("{count}", String(results.length)),
  );

  onMount(() => {
    // Keep what was typed before hydration.
    if (input && input.value !== query) query = input.value;
  });

  const links = () => [...(list?.querySelectorAll("a") ?? [])];

  function onInputKey(event: KeyboardEvent) {
    if (event.key === "ArrowDown" && results.length > 0) {
      event.preventDefault();
      links()[0]?.focus();
    } else if (event.key === "Escape" && query !== "") {
      event.preventDefault();
      query = "";
    }
  }

  function onListKey(event: KeyboardEvent) {
    const all = links();
    const index = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (index === -1) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      all[Math.min(index + 1, all.length - 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index === 0) input?.focus();
      else all[index - 1]?.focus();
    }
  }

  function onSubmit(event: SubmitEvent) {
    const first = results[0];
    if (!first) return;
    event.preventDefault();
    location.assign(first.path);
  }
</script>

<div class="tool-search">
  <form role="search" {action} method="get" onsubmit={onSubmit}>
    <label class="visually-hidden" for="home-search">{labels.label}</label>
    <div class="field">
      <input
        bind:this={input}
        bind:value={query}
        id="home-search"
        type="search"
        name="q"
        placeholder={labels.label}
        autocomplete="off"
        spellcheck="false"
        aria-controls="home-search-results"
        aria-describedby="home-search-status"
        data-search-primary
        onkeydown={onInputKey}
      />
      <kbd aria-hidden="true">/</kbd>
    </div>
    <button type="submit" class="visually-hidden">{labels.submit}</button>
  </form>
  <p id="home-search-status" class="visually-hidden" role="status">{status}</p>
  <div id="home-search-results">
    {#if active}
      {#if results.length > 0}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <ul class="results" role="list" bind:this={list} onkeydown={onListKey}>
          {#each results as entry (entry.id)}
            <li>
              <a href={entry.path}>
                <span class="name">{entry.name}</span>
                <span class="summary">{entry.summary}</span>
              </a>
            </li>
          {/each}
        </ul>
      {:else}
        <div class="empty">
          <p class="empty-title">{labels.emptyTitle}</p>
          <p>{labels.emptyText} <a href={action}>{labels.browse}</a></p>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .tool-search {
      display: grid;
      gap: var(--space-2);
    }

    .field {
      position: relative;
    }

    input {
      inline-size: 100%;
      min-block-size: 56px;
      padding-inline: var(--space-4) var(--space-12);
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
      color: var(--ink);
      background-color: var(--surface);
      font: inherit;
      font-size: var(--font-size-lg);
    }

    input::placeholder {
      color: var(--muted);
      opacity: 1;
    }

    input:focus-visible {
      border-color: var(--focus);
    }

    kbd {
      position: absolute;
      inset-block: 0;
      inset-inline-end: var(--space-4);
      align-self: center;
      block-size: fit-content;
      margin-block: auto;
      padding-inline: var(--space-1);
      border: 1px solid var(--hairline);
      border-radius: var(--r-control);
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .results {
      display: grid;
      gap: 2px;
      padding: var(--space-2);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      list-style: none;
    }

    .results a {
      display: grid;
      gap: 2px;
      padding: var(--space-2) var(--space-3);
      border-radius: var(--r-control);
      color: var(--ink);
      text-decoration-line: none;
    }

    .results a:hover,
    .results a:focus-visible {
      background-color: var(--tint);
    }

    .name {
      font-weight: var(--font-weight-semibold);
    }

    .summary {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .empty {
      display: grid;
      gap: var(--space-1);
      padding: var(--space-4);
      border: 1px dashed var(--border-input);
      border-radius: var(--r-panel);
      font-size: var(--font-size-sm);
    }

    .empty-title {
      font-weight: var(--font-weight-semibold);
    }
  }
</style>
