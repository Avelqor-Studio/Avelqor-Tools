<!-- The root that Deferred renders on the server and hydrates in the browser: its children only. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}
