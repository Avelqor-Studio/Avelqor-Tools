<!-- Test fixture for Deferred (Deferred.test.ts, Deferred.server.test.ts): island state read and
     written from inside a deferred part, and a Field on each side for the id prefixes. -->
<script lang="ts">
  import Deferred from "./Deferred.svelte";
  import Field from "./Field.svelte";

  let count = $state(0);
</script>

<p data-outside>{count}</p>
<Field type="text" label="Outside" />
<Deferred>
  <button type="button" onclick={() => (count += 1)}>Add {count}</button>
  <Field type="text" label="Inside" />
</Deferred>
