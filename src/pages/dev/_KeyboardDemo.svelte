<!--
  Interactive part of the dev preview (/dev/components/): activation, the loading guard,
  a live error and a custom control. Used by tests/e2e/dev-components.spec.ts.
-->
<script lang="ts">
  import { Plus } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";

  let count = $state(0);
  let busyClicks = $state(0);
  let name = $state("");
  let error = $state<string | undefined>(undefined);
  let volume = $state(40);

  function validate() {
    error = name.trim() ? undefined : "Enter a name.";
  }
</script>

<div class="demo">
  <div class="row">
    <Button icon={Plus} onclick={() => count++}>Add one</Button>
    <output data-testid="count">Clicked {count} times</output>
  </div>
  <div class="row">
    <Button variant="secondary" loading onclick={() => busyClicks++}>Saving</Button>
    <output data-testid="busy-clicks">Busy clicks: {busyClicks}</output>
  </div>
  <Field
    type="text"
    label="Name"
    hint="Leave empty and validate to see the error."
    {error}
    bind:value={name}
  />
  <div class="row">
    <Button variant="ghost" onclick={validate}>Validate name</Button>
  </div>
  <Field label="Volume" hint="A custom control receives id and aria attributes.">
    {#snippet control(attrs)}
      <input {...attrs} class="range" type="range" min="0" max="100" bind:value={volume} />
    {/snippet}
  </Field>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .demo {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .range {
      inline-size: 100%;
      min-block-size: 1.5rem;
      accent-color: var(--ink);
    }
  }
</style>
