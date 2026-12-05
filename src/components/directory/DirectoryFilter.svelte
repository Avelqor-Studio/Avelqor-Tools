<!--
  Tools directory list and filter. Server-rendered, it is the full grouped
  list: a section per category with an anchor, compact rows, and chips that jump to each section,
  so everything works without JavaScript. Hydrated, the field filters as you type (accent- and
  case-insensitive, src/lib/search) and the chips become toggle buttons that show one category
  (All shows every one). The result count is announced politely; an empty result shows an empty
  state with a Clear button. A `?q=` from the Home search form pre-fills the field. Selected chips
  are inverted; no category color outside the icon plates. Nothing typed here is sent anywhere.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import type { CatalogCategory } from "../../lib/catalog";
  import { filterEntries } from "../../lib/search";
  import CategoryChip from "../ui/CategoryChip.svelte";
  import CategoryTile from "../ui/CategoryTile.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import ToolCard from "../ui/ToolCard.svelte";

  interface Labels {
    readonly search: string;
    readonly categories: string;
    readonly all: string;
    readonly none: string;
    readonly one: string;
    readonly other: string;
    readonly emptyTitle: string;
    readonly emptyText: string;
    readonly clear: string;
    readonly sample: string;
  }

  interface Props {
    groups: readonly CatalogCategory[];
    labels: Labels;
  }

  let { groups, labels }: Props = $props();

  let query = $state("");
  let category = $state("");
  let mounted = $state(false);
  let input: HTMLInputElement | undefined = $state();

  const all = $derived(groups.flatMap((group) => group.tools));
  const matches = $derived(new Set(filterEntries(all, query).map((tool) => tool.id)));
  const visible = $derived(
    groups
      .filter((group) => category === "" || group.id === category)
      .map((group) => ({ ...group, tools: group.tools.filter((tool) => matches.has(tool.id)) }))
      .filter((group) => group.tools.length > 0),
  );
  const count = $derived(visible.reduce((sum, group) => sum + group.tools.length, 0));
  const filtering = $derived(query.trim() !== "" || category !== "");
  const status = $derived(
    !filtering
      ? ""
      : count === 0
        ? labels.none
        : count === 1
          ? labels.one
          : labels.other.replace("{count}", String(count)),
  );

  onMount(() => {
    mounted = true;
    const q = new URLSearchParams(location.search).get("q");
    if (q) query = q;
    else if (input && input.value) query = input.value;
  });

  function clear() {
    query = "";
    category = "";
    input?.focus();
  }
</script>

<div class="directory-filter">
  <form role="search" class="search" onsubmit={(event) => event.preventDefault()}>
    <label class="visually-hidden" for="directory-search">{labels.search}</label>
    <div class="field">
      <input
        bind:this={input}
        bind:value={query}
        id="directory-search"
        type="search"
        name="q"
        placeholder={labels.search}
        autocomplete="off"
        spellcheck="false"
        aria-describedby="directory-status"
        aria-controls="directory-results"
        data-search-primary
      />
      <kbd aria-hidden="true">/</kbd>
    </div>
  </form>

  {#if groups.length > 1}
    <div class="chips" role="group" aria-label={labels.categories}>
      {#if mounted}
        <CategoryChip
          label={labels.all}
          pressed={category === ""}
          onclick={() => (category = "")}
        />
        {#each groups as group (group.id)}
          <CategoryChip
            label={group.name}
            pressed={category === group.id}
            onclick={() => (category = category === group.id ? "" : group.id)}
          />
        {/each}
      {:else}
        {#each groups as group (group.id)}
          <CategoryChip label={group.name} href={`#${group.id}`} />
        {/each}
      {/if}
    </div>
  {/if}

  <p id="directory-status" class="visually-hidden" role="status">{status}</p>

  <div id="directory-results" class="results">
    {#each visible as group (group.id)}
      <section class="category" id={group.id} aria-labelledby={`${group.id}-title`}>
        <h2 class="category-title" id={`${group.id}-title`}>
          <CategoryTile category={group.id} size={24} />
          {#if group.hubPath}
            <a href={group.hubPath}>{group.name}</a>
          {:else}
            {group.name}
          {/if}
          <span class="count"><bdi>{group.tools.length}</bdi></span>
        </h2>
        <div class="rows">
          {#each group.tools as tool (tool.id)}
            <ToolCard {tool} variant="row" sampleLabel={labels.sample} />
          {/each}
        </div>
      </section>
    {:else}
      <EmptyState title={labels.emptyTitle} text={labels.emptyText}>
        {#snippet action()}
          <button type="button" class="clear" onclick={clear}>{labels.clear}</button>
        {/snippet}
      </EmptyState>
    {/each}
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .directory-filter {
      display: grid;
      gap: var(--space-6);
    }

    .search {
      max-inline-size: 40rem;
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
      block-size: fit-content;
      margin-block: auto;
      padding-inline: var(--space-1);
      border: 1px solid var(--hairline);
      border-radius: var(--r-control);
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .results {
      display: grid;
      gap: var(--space-12);
      margin-block-start: var(--space-4);
    }

    .category {
      display: grid;
      gap: var(--space-4);
      scroll-margin-block-start: var(--space-4);
    }

    .category-title {
      display: flex;
      align-items: baseline;
      gap: var(--space-2);
      font-size: var(--font-size-2xl);
    }

    .category-title :global(.category-tile) {
      align-self: center;
    }

    .category-title a {
      text-decoration-line: none;
    }

    .category-title a:hover {
      text-decoration-line: underline;
    }

    .count {
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-regular);
      color: var(--muted);
    }

    .rows {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
      gap: var(--space-3);
    }

    /* Secondary button. */
    .clear {
      min-block-size: 40px;
      padding-inline: var(--space-4);
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
      color: var(--ink);
      background-color: transparent;
      font: inherit;
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-semibold);
      cursor: pointer;
    }

    .clear:hover {
      background-color: var(--tint);
    }
  }
</style>
