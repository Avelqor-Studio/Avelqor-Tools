<!-- Test fixture for deferred-order.test.ts: an island root that queues a part from onMount, as
     Deferred.svelte does. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { deferPart } from "./deferred-queue";

  let { onpart }: { onpart: () => void } = $props();
  let root: HTMLDivElement;

  onMount(() => deferPart(root, onpart));
</script>

<div bind:this={root}></div>
