<!--
  The GPA calculator island: rows of courses with a letter grade, credits and (when honors and AP
  classes count) a level; the GPA, the weighted GPA and, with a GPA so far, the cumulative GPA, on
  a chosen letter scale (gpa-tool.ts). The default result is in the server HTML. As on the
  calculators, the inputs reach the address only when the user copies the link.
-->
<script lang="ts">
  import { Copy, Link, Plus, RotateCcw, X } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
  import { GPA_SCALE_IDS, type GpaScaleId, LEVELS } from "../../lib/school/grades";
  import { createFragmentSync } from "../../lib/url-state";
  import {
    codec,
    defaultDraft,
    emptyRow,
    evaluate,
    type GpaDraft,
    lettersOf,
    MAX_NAME,
    MAX_NUMBER_TEXT,
    MAX_ROWS,
    readFragment,
    resultText,
    toState,
    withScale,
  } from "./gpa-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<GpaDraft>(defaultDraft());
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
  const letters = $derived(lettersOf(draft.scale));

  const label = (key: string, values: Record<string, string> = {}): string =>
    t(key as UiKey, values, locale);

  function load(next: GpaDraft): void {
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
    // Focus the new row's grade, as its name is optional.
    queueMicrotask(() => document.getElementById(`${uid}-grade-${key}`)?.focus());
  }

  function removeRow(index: number): void {
    if (draft.rows.length <= 1) return;
    draft.rows.splice(index, 1);
    keys.splice(index, 1);
    changed();
    const key = keys[Math.min(index, keys.length - 1)];
    queueMicrotask(() => document.getElementById(`${uid}-grade-${key}`)?.focus());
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
      copyStatus = label("gpa.resultCopied");
    } catch {
      copyStatus = label("gpa.copyResultFailed");
    }
  }

  async function copyLink(): Promise<void> {
    // The one place the inputs are written to the address. Invalid inputs make no link.
    if (!outcome.ok) {
      copyStatus = label("gpa.link.invalid");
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
  const priorError = (field: "priorGpa" | "priorCredits"): string | undefined =>
    !outcome.ok ? outcome.prior.get(field) : undefined;
</script>

<div class="calculator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <div class="field-row options">
      <Field
        type="select"
        label={label("gpa.scale")}
        options={GPA_SCALE_IDS.map((value) => ({ value, label: label(`gpa.scale.${value}`) }))}
        bind:value={() => draft.scale, (value) => (draft = withScale(draft, value as GpaScaleId))}
      />
      <Field
        type="checkbox"
        label={label("gpa.levels")}
        hint={label("gpa.levels.hint")}
        bind:checked={draft.levels}
      />
    </div>

    <fieldset class="items" aria-describedby={`${uid}-items-hint`}>
      <legend>{label("gpa.courses")}</legend>
      <p class="hint" id={`${uid}-items-hint`}>{label("gpa.courses.hint")}</p>
      <div class="grid" class:with-levels={draft.levels}>
        <div class="head" aria-hidden="true">
          <span class="name">{label("gpa.name")}</span>
          <span>{label("gpa.grade")}</span>
          <span>{label("gpa.credits")}</span>
          {#if draft.levels}<span>{label("gpa.level")}</span>{/if}
        </div>
        {#each draft.rows as row, index (keys[index])}
          {@const key = keys[index]}
          {@const number = String(index + 1)}
          {@const error = rowError(index)}
          {@const errorId = `${uid}-error-${key}`}
          <div class="row" role="group" aria-label={label("gpa.row", { number })}>
            <input
              class="control name"
              type="text"
              aria-label={label("gpa.row.name", { number })}
              autocomplete="off"
              maxlength={MAX_NAME}
              bind:value={row.name}
            />
            <select
              class="control"
              id={`${uid}-grade-${key}`}
              aria-label={label("gpa.row.grade", { number })}
              bind:value={row.grade}
            >
              <option value="">{label("gpa.noGrade")}</option>
              {#each letters as letter (letter)}
                <option value={letter}>{letter}</option>
              {/each}
            </select>
            <input
              class="control"
              type="text"
              inputmode="decimal"
              aria-label={label("gpa.row.credits", { number })}
              aria-invalid={error ? "true" : undefined}
              aria-describedby={error ? errorId : undefined}
              autocomplete="off"
              spellcheck="false"
              maxlength={MAX_NUMBER_TEXT}
              bind:value={row.credits}
            />
            {#if draft.levels}
              <select
                class="control"
                aria-label={label("gpa.row.level", { number })}
                bind:value={row.level}
              >
                {#each LEVELS as level (level)}
                  <option value={level}>{label(`gpa.level.${level}`)}</option>
                {/each}
              </select>
            {/if}
            <span class="remove">
              <Button
                variant="ghost"
                icon={X}
                label={label("gpa.row.remove", { number })}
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
          onclick={addRow}>{label("gpa.addRow")}</Button
        >
      </div>
    </fieldset>

    <fieldset class="prior" aria-describedby={`${uid}-prior-hint`}>
      <legend>{label("gpa.prior")}</legend>
      <p class="hint" id={`${uid}-prior-hint`}>{label("gpa.prior.hint")}</p>
      <div class="field-row options">
        <Field
          type="text"
          label={label("gpa.priorGpa")}
          error={priorError("priorGpa")}
          inputmode="decimal"
          autocomplete="off"
          maxlength={MAX_NUMBER_TEXT}
          bind:value={draft.priorGpa}
        />
        <Field
          type="text"
          label={label("gpa.priorCredits")}
          error={priorError("priorCredits")}
          inputmode="decimal"
          autocomplete="off"
          maxlength={MAX_NUMBER_TEXT}
          bind:value={draft.priorCredits}
        />
      </div>
    </fieldset>
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{label("gpa.result")}</h2>
    {#if outcome.ok}
      {@const view = outcome.view}
      <dl class="figures">
        <div class="main">
          <dt>{label("gpa.result.gpa")}</dt>
          <dd data-result="gpa">{view.unweighted.gpa}</dd>
        </div>
        {#if view.weighted}
          <div>
            <dt>{label("gpa.result.weighted")}</dt>
            <dd data-result="weighted">{view.weighted.gpa}</dd>
          </div>
        {/if}
        {#if view.cumulative}
          <div>
            <dt>{label(`gpa.result.cumulative.${view.cumulative.kind}`)}</dt>
            <dd data-result="cumulative">{view.cumulative.gpa}</dd>
          </div>
        {/if}
      </dl>
      <p class="note" data-result="method">
        {label(view.method === "equal" ? "gpa.note.equal" : "gpa.note.weighted", {
          quality: view.unweighted.qualityPoints,
          counted: view.unweighted.counted,
        })}
      </p>
      {#if view.weighted}
        <p class="note">{label("gpa.note.levels", { quality: view.weighted.qualityPoints })}</p>
      {/if}
      {#if view.cumulative}
        <p class="note">
          {label("gpa.note.cumulative", {
            quality: view.cumulative.qualityPoints,
            counted: view.cumulative.counted,
          })}
        </p>
      {/if}
    {:else}
      <p class="note" role="status">{outcome.error || t("ln.invalid", {}, locale)}</p>
    {/if}
  </section>
  <p class="visually-hidden" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="primary" icon={Copy} disabled={!outcome.ok} onclick={copyResult}
      >{label("gpa.copyResult")}</Button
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

    .items,
    .prior {
      display: grid;
      gap: var(--space-3);
      min-inline-size: 0;
      container-type: inline-size;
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
      grid-template-columns: minmax(0, 1fr) minmax(4.5rem, 5.5rem) minmax(4rem, 5rem) 2.75rem;
      column-gap: var(--space-2);
    }

    .grid.with-levels {
      grid-template-columns:
        minmax(0, 1fr) minmax(4.5rem, 5.5rem) minmax(4rem, 5rem) minmax(6.5rem, 10rem)
        2.75rem;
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

    /* Narrow with levels: the course name and the remove button on one line, the grade, credits
       and level below them. */
    @container (inline-size < 34rem) {
      .grid.with-levels {
        grid-template-columns: minmax(4.5rem, 1fr) minmax(4rem, 1fr) minmax(6.5rem, 2fr) 2.75rem;
        row-gap: var(--space-1);
      }

      .with-levels .name {
        grid-column: 1 / 4;
      }

      .with-levels .head .name {
        grid-column: 1 / -1;
      }

      .with-levels .remove {
        grid-column: 4;
        grid-row: 1;
      }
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

    select.control {
      padding-inline: var(--space-2);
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
    }

    .main dd {
      font-size: var(--font-size-xl);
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
