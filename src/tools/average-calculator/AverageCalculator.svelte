<!--
  The average calculator island: a list of numbers with its mean, median, mode, range, count, sum,
  smallest and largest, or rows of values and weights with their weighted average
  (average-tool.ts). The default result is in the server HTML. As on the calculators, the inputs
  reach the address only when the user copies the link.
-->
<script lang="ts">
  import { Copy, Link, Plus, RotateCcw, X } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
  import { createFragmentSync } from "../../lib/url-state";
  import {
    type AverageDraft,
    codec,
    DECIMAL_CHOICES,
    defaultDraft,
    emptyRow,
    evaluate,
    MAX_NUMBER_TEXT,
    MAX_ROWS,
    MAX_TEXT,
    type Mode,
    MODES,
    readFragment,
    resultText,
    toState,
  } from "./average-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<AverageDraft>(defaultDraft());
  /** Keys that follow each row when another is removed, so focus and edits stay with it. */
  let nextKey = 0;
  const newKeys = (count: number): number[] => Array.from({ length: count }, () => nextKey++);
  let keys = $state<number[]>(newKeys(defaultDraft().rows.length));
  let edited = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  /** The draft the address describes after Copy link, or null when it holds no data. */
  let linkedTo: string | null = null;
  let announcement = $state("");

  const outcome = $derived(evaluate(draft, locale));

  const label = (key: string, values: Record<string, string> = {}): string =>
    t(key as UiKey, values, locale);

  function load(next: AverageDraft): void {
    draft = next;
    keys = newKeys(next.rows.length);
  }

  function restore(hash: string): void {
    const { draft: state, invalid } = readFragment(hash);
    load(state);
    linkIssues = invalid;
    linkedTo = JSON.stringify(state);
  }

  function changed(): void {
    copyStatus = "";
    edited = true;
  }

  function addRow(): void {
    if (draft.rows.length >= MAX_ROWS) return;
    draft.rows.push(emptyRow());
    keys.push(nextKey++);
    changed();
    const key = keys.at(-1);
    queueMicrotask(() => document.getElementById(`${uid}-value-${key}`)?.focus());
  }

  function removeRow(index: number): void {
    if (draft.rows.length <= 1) return;
    draft.rows.splice(index, 1);
    keys.splice(index, 1);
    changed();
    const key = keys[Math.min(index, keys.length - 1)];
    queueMicrotask(() => document.getElementById(`${uid}-value-${key}`)?.focus());
  }

  function reset(): void {
    load(defaultDraft());
    linkIssues = false;
    copyStatus = "";
    announcement = "";
    edited = false;
    linkedTo = null;
    sync.update(codec.defaults);
    sync.flush();
  }

  async function copyResult(): Promise<void> {
    const text = resultText(draft, locale);
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      copyStatus = label("av.resultCopied");
    } catch {
      copyStatus = label("av.copyResultFailed");
    }
  }

  async function copyLink(): Promise<void> {
    // The one place the inputs are written to the address. Invalid inputs make no link.
    if (!outcome.ok) {
      copyStatus = label("av.link.invalid");
      return;
    }
    sync.update(toState(draft));
    linkedTo = JSON.stringify(draft);
    sync.flush();
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyStatus = label("ln.linkCopied");
    } catch {
      copyStatus = label("ln.copyFailed");
    }
  }

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      sync.dispose();
    };
  });

  // An edit makes a link in the address stale: remove it (Copy link writes it again).
  $effect(() => {
    const now = JSON.stringify(draft);
    untrack(() => {
      if (linkedTo === null || linkedTo === now) return;
      linkedTo = null;
      copyStatus = "";
      sync.update(codec.defaults);
      sync.flush();
    });
  });

  // After an edit, the result is announced once typing pauses.
  $effect(() => {
    const text = resultText(draft, locale);
    if (!edited || !text) return;
    const timer = setTimeout(() => {
      announcement = `${text}.`;
    }, 600);
    return () => clearTimeout(timer);
  });

  const rowError = (index: number) => (!outcome.ok ? outcome.rows.get(index) : undefined);
</script>

<div class="calculator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <div class="field-row options">
      <Field
        type="radio"
        segmented
        label={label("av.mode")}
        options={MODES.map((value) => ({ value, label: label(`av.mode.${value}`) }))}
        bind:value={() => draft.mode, (value) => (draft.mode = value as Mode)}
      />
      <Field
        type="select"
        label={label("av.decimals")}
        hint={label("av.decimals.hint")}
        options={DECIMAL_CHOICES.map((value) => ({ value: String(value), label: String(value) }))}
        bind:value={() => String(draft.decimals), (value) => (draft.decimals = Number(value))}
      />
    </div>

    {#if draft.mode === "list"}
      <Field
        type="textarea"
        label={label("av.numbers")}
        hint={label("av.numbers.hint")}
        error={!outcome.ok ? (outcome.numbers ?? undefined) : undefined}
        rows={4}
        maxlength={MAX_TEXT}
        autocomplete="off"
        spellcheck="false"
        inputmode="decimal"
        bind:value={draft.numbers}
      />
    {:else}
      <fieldset class="items" aria-describedby={`${uid}-items-hint`}>
        <legend>{label("av.items")}</legend>
        <p class="hint" id={`${uid}-items-hint`}>{label("av.items.hint")}</p>
        <div class="grid">
          <div class="head" aria-hidden="true">
            <span>{label("av.value")}</span>
            <span>{label("av.weight")}</span>
          </div>
          {#each draft.rows as row, index (keys[index])}
            {@const key = keys[index]}
            {@const number = String(index + 1)}
            {@const error = rowError(index)}
            {@const errorId = `${uid}-error-${key}`}
            <div class="row" role="group" aria-label={label("av.row", { number })}>
              <input
                class="control"
                id={`${uid}-value-${key}`}
                type="text"
                inputmode="decimal"
                aria-label={label("av.row.value", { number })}
                aria-invalid={error?.field === "value" ? "true" : undefined}
                aria-describedby={error?.field === "value" ? errorId : undefined}
                autocomplete="off"
                spellcheck="false"
                maxlength={MAX_NUMBER_TEXT}
                bind:value={row.value}
              />
              <input
                class="control"
                type="text"
                inputmode="decimal"
                aria-label={label("av.row.weight", { number })}
                aria-invalid={error?.field === "weight" ? "true" : undefined}
                aria-describedby={error?.field === "weight" ? errorId : undefined}
                autocomplete="off"
                spellcheck="false"
                maxlength={MAX_NUMBER_TEXT}
                bind:value={row.weight}
              />
              <span class="remove">
                <Button
                  variant="ghost"
                  icon={X}
                  label={label("av.row.remove", { number })}
                  disabled={draft.rows.length <= 1}
                  onclick={() => removeRow(index)}
                />
              </span>
              <p class="row-error" id={errorId} aria-live="polite">{error?.message ?? ""}</p>
            </div>
          {/each}
        </div>
        <div>
          <Button
            variant="secondary"
            icon={Plus}
            disabled={draft.rows.length >= MAX_ROWS}
            onclick={addRow}>{label("av.addRow")}</Button
          >
        </div>
      </fieldset>
    {/if}
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{label("av.result")}</h2>
    {#if outcome.ok && outcome.view.kind === "list"}
      {@const view = outcome.view}
      <dl class="figures">
        <div class="main">
          <dt>{label("av.result.mean")}</dt>
          <dd data-result="mean">{view.mean}</dd>
        </div>
        <div>
          <dt>{label("av.result.median")}</dt>
          <dd data-result="median">{view.median}</dd>
        </div>
        <div>
          <dt>{label("av.result.mode")}</dt>
          <dd data-result="mode">{view.mode ?? label("av.result.noMode")}</dd>
        </div>
        <div>
          <dt>{label("av.result.range")}</dt>
          <dd data-result="range">{view.range}</dd>
        </div>
      </dl>
      <dl class="figures small">
        <div>
          <dt>{label("av.result.count")}</dt>
          <dd data-result="count">{view.count}</dd>
        </div>
        <div>
          <dt>{label("av.result.sum")}</dt>
          <dd data-result="sum">{view.sum}</dd>
        </div>
        <div>
          <dt>{label("av.result.min")}</dt>
          <dd data-result="min">{view.min}</dd>
        </div>
        <div>
          <dt>{label("av.result.max")}</dt>
          <dd data-result="max">{view.max}</dd>
        </div>
      </dl>
      <p class="note" data-result="method">
        {label(view.meanRounded ? "av.note.meanRounded" : "av.note.mean", {
          sum: view.sum,
          count: view.count,
          mean: view.mean,
        })}
      </p>
      <p class="note">
        {view.middle.length === 2
          ? label("av.note.medianEven", { a: view.middle[0] ?? "", b: view.middle[1] ?? "" })
          : label("av.note.medianOdd", { a: view.middle[0] ?? "", count: view.count })}
      </p>
      <p class="note">
        {view.mode === null
          ? label("av.note.noMode")
          : view.modes === 1
            ? label("av.note.mode", { times: view.modeCount })
            : label("av.note.modes", { modes: String(view.modes), times: view.modeCount })}
      </p>
      {#if view.sorted !== null}
        <p class="note" data-result="sorted">{label("av.note.sorted", { list: view.sorted })}</p>
      {/if}
      {#if view.digitComma}
        <p class="note warning" data-result="comma">{label("av.note.digitComma")}</p>
      {/if}
    {:else if outcome.ok && outcome.view.kind === "weighted"}
      {@const view = outcome.view}
      <dl class="figures">
        <div class="main">
          <dt>{label("av.result.weighted")}</dt>
          <dd data-result="weighted">{view.average}</dd>
        </div>
        <div>
          <dt>{label("av.result.totalWeight")}</dt>
          <dd data-result="total-weight">{view.totalWeight}</dd>
        </div>
      </dl>
      <p class="note" data-result="method">
        {label("av.note.weighted", { products: view.products, weight: view.totalWeight })}
      </p>
      <p class="note">{label("av.note.unweighted", { count: view.count, mean: view.mean })}</p>
    {:else if !outcome.ok}
      <p class="note">{outcome.error || t("ln.invalid", {}, locale)}</p>
    {/if}
  </section>
  <p class="visually-hidden" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="primary" icon={Copy} disabled={!outcome.ok} onclick={copyResult}
      >{label("av.copyResult")}</Button
    >
    <Button variant="secondary" icon={Link} onclick={copyLink}>{label("ln.copyLink")}</Button>
    <Button variant="ghost" icon={RotateCcw} onclick={reset}>{label("ln.reset")}</Button>
    <p class="copy-status" role="status">{copyStatus}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .calculator,
    .inputs {
      display: grid;
      gap: var(--space-6);
    }

    .options {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
      align-items: start;
      gap: var(--space-4);
    }

    .link-issues,
    .results {
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .link-issues {
      padding: var(--space-3) var(--space-4);
      font-size: var(--font-size-sm);
    }

    .calculator :global(textarea) {
      font-variant-numeric: tabular-nums;
      resize: vertical;
    }

    .items {
      display: grid;
      gap: var(--space-3);
      min-inline-size: 0;
    }

    legend {
      font-weight: var(--font-weight-medium);
    }

    .hint,
    .note,
    .head {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 2.75rem;
      column-gap: var(--space-2);
      max-inline-size: 32rem;
    }

    .head,
    .row {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      align-items: center;
    }

    .head {
      padding-block-end: var(--space-1);
    }

    .row-error {
      grid-column: 1 / -1;
      min-block-size: var(--space-2);
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-medium);
      color: var(--danger);
    }

    .control {
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: 2.75rem;
      padding-block: var(--space-2);
      padding-inline: var(--space-3);
      font: inherit;
      color: var(--ink);
      background-color: var(--surface);
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
    }

    .control:hover:not([aria-invalid="true"]),
    .control:focus-visible:not([aria-invalid="true"]) {
      border-color: var(--ink);
    }

    .control[aria-invalid="true"] {
      border-color: var(--danger);
      box-shadow: inset 0 0 0 1px var(--danger);
    }

    .results {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
      padding: var(--space-6);
    }

    .figures {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4) var(--space-8);
    }

    dt {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    dd {
      font-size: var(--font-size-lg);
      font-weight: var(--font-weight-extrabold);
      overflow-wrap: anywhere;
    }

    .main dd {
      font-size: var(--font-size-xl);
    }

    .small dd {
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-medium);
    }

    .note {
      overflow-wrap: anywhere;
    }

    .warning {
      color: var(--ink);
      font-weight: var(--font-weight-medium);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .copy-status {
      font-size: var(--font-size-sm);
    }
  }
</style>
