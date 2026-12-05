<script lang="ts">
  import { Check } from "lucide";
  import Icon from "../../../../../src/components/core/Icon.svelte";

  let count = $state(0);
</script>

<button type="button" onclick={() => count++}><Icon icon={Check} /> {count}</button>
