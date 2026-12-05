<script lang="ts">
  // Demo island for the ToolLayout fixtures: one input and its result, server-rendered, so both
  // are in the HTML before hydration. It publishes its state for the next-step card, as tool
  // islands do.
  import { contentFormatters } from "../../i18n";
  import { publishToolState } from "../../lib/url-state";
  import { demoTool, double } from "./_tool-layout-tools";

  // Same logic and same Intl options as the worked example, so equal inputs show equal text.
  const format = contentFormatters("en").number(demoTool.example.formats?.["result.doubled"]);

  let amount = $state(1000);
  const doubled = $derived(format.format(double(amount)));

  $effect(() => publishToolState(demoTool, { amount }));
</script>

<div class="demo">
  <label for="demo-amount">Amount</label>
  <input id="demo-amount" type="number" min="0" bind:value={amount} />
  <p>Doubled: <output class="figures" for="demo-amount">{doubled}</output></p>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .demo {
      display: grid;
      gap: var(--space-2);
      max-inline-size: 24rem;
      padding: var(--space-6);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    label {
      font-weight: var(--font-weight-medium);
    }

    input {
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
      color: var(--ink);
      background-color: var(--surface);
      font: inherit;
    }

    output {
      font-weight: var(--font-weight-bold);
      color: var(--ink);
    }
  }
</style>
