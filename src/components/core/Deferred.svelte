<!--
  Deferred hydration of a part of an island (deferred-queue.ts). The server renders the
  children as a root of their own (DeferredRoot) inside one `.deferred` element (display:
  contents, so layout and the accessibility tree are as without it). While the island hydrates,
  `{@html}` adopts that element as it is, without walking it; the part hydrates in a later task of
  its own, with the same snippet, so it reads and writes the island's state as before.
  Rendered without server markup (unit tests, a failed hydration), the children render in place
  at once. Under `astro dev` they always do, on the server too, and hydrate with the island:
  Svelte's dev build compares `{@html}` content between server and browser, which adoption leaves
  different on purpose. Children must not depend on Svelte context: the part is a root of its own.
-->
<script lang="ts">
  import { hydrate, onMount, type Snippet, unmount } from "svelte";
  import { render } from "svelte/server";
  import { deferPart } from "./deferred-queue";
  import DeferredRoot from "./DeferredRoot.svelte";

  let { children }: { children: Snippet } = $props();

  const uid = $props.id();
  const id = `${uid}-deferred`;
  // Ids inside the part come from its own root on the server; the prefix keeps them apart from
  // the island's.
  const idPrefix = `${uid}d`;
  /** The part's root renders the island's snippet, so it reads and writes the island's state. */
  const rootProps = {
    get children() {
      return children;
    },
  };

  /** The part's markup on the server; in the browser, any non-empty value adopts it. */
  const adopted: string | null = import.meta.env.DEV
    ? null
    : import.meta.env.SSR
      ? `<div class="deferred" id="${id}">${render(DeferredRoot, { props: rootProps, idPrefix }).body}</div>`
      : document.getElementById(id)
        ? "<!--deferred-->"
        : null;

  onMount(() => {
    if (adopted === null) return;
    const target = document.getElementById(id);
    if (!target) return;
    let part: ReturnType<typeof hydrate> | undefined;
    const cancel = deferPart(target, () => {
      // Ids are read back from the server markup while hydrating, so no prefix is needed here.
      part = hydrate(DeferredRoot, { target, props: rootProps });
    });
    return () => {
      cancel();
      if (part) void unmount(part);
    };
  });
</script>

{#if adopted !== null}
  {@html adopted}
{:else}
  <div class="deferred">{@render children()}</div>
{/if}

<style>
  /* Repeats the order from index.css so this layer never lands first (see src/styles/index.css). */
  @layer reset, tokens, base, components, utilities;

  @layer components {
    /* The server's wrapper is markup from a string, without this component's scoping class. */
    :global(.deferred) {
      display: contents;
    }
  }
</style>
