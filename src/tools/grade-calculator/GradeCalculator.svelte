<!--
  The grade calculator island: Course grade (rows of graded work with a grade and a weight, the
  weighted grade with its letter and grade points) or Final exam (the current grade, the final's
  weight and the grade wanted, the score needed on the final and for each letter), on a chosen
  letter scale (grade-tool.ts). The default results are in the server HTML. As on the calculators,
  the inputs reach the address only when the user copies the link.
-->
<script lang="ts">
  import { Copy, Link, Plus, RotateCcw, X } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
  import { SCALE_IDS, type ScaleId } from "../../lib/school/grades";
  import { createFragmentSync } from "../../lib/url-state";
  import {
    codec,
    defaultDraft,
    emptyRow,
    evaluateCourse,
    evaluateFinal,
    finalFromCourse,
    type GradeDraft,
    MAX_GRADE_TEXT,
    MAX_NAME,
    MAX_NUMBER_TEXT,
    MAX_ROWS,
    MODES,
    type Mode,
    readFragment,
    resultText,
    toState,
  } from "./grade-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<GradeDraft>(defaultDraft());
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

  const course = $derived(draft.mode === "course" ? evaluateCourse(draft, locale) : null);
  const final = $derived(draft.mode === "final" ? evaluateFinal(draft, locale) : null);
  const valid = $derived(draft.mode === "course" ? course?.ok === true : final?.ok === true);

  const label = (key: string, values: Record<string, string> = {}): string =>
    t(key as UiKey, values, locale);

  function load(next: GradeDraft): void {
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

  function toFinal(): void {
    if (!course?.ok) return;
    draft = finalFromCourse(draft, course.view);
    changed();
    // The button leaves with the mode it belongs to: keep focus on the field it filled in.
    queueMicrotask(() => document.getElementById(`${uid}-current`)?.focus());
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
      copyStatus = label("gc.resultCopied");
    } catch {
      copyStatus = label("gc.copyResultFailed");
    }
  }

  async function copyLink(): Promise<void> {
    // The one place the inputs are written to the address. Invalid inputs make no link.
    if (!valid) {
      copyStatus = label("gc.link.invalid");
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

  const rowError = (index: number) => (course && !course.ok ? course.rows.get(index) : undefined);
  const finalError = (field: "current" | "finalWeight" | "target"): string | undefined =>
    final && !final.ok ? final.errors.get(field) : undefined;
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
        label={label("gc.mode")}
        options={MODES.map((value) => ({ value, label: label(`gc.mode.${value}`) }))}
        bind:value={() => draft.mode, (value) => (draft.mode = value as Mode)}
      />
      <Field
        type="select"
        label={label("gc.scale")}
        options={SCALE_IDS.map((value) => ({ value, label: label(`gc.scale.${value}`) }))}
        bind:value={() => draft.scale, (value) => (draft.scale = value as ScaleId)}
      />
    </div>

    {#if draft.mode === "course"}
      <fieldset class="items" aria-describedby={`${uid}-items-hint`}>
        <legend>{label("gc.items")}</legend>
        <p class="hint" id={`${uid}-items-hint`}>{label("gc.items.hint")}</p>
        <div class="grid">
          <div class="head" aria-hidden="true">
            <span>{label("gc.name")}</span>
            <span>{label("gc.grade")}</span>
            <span>{label("gc.weight")}</span>
          </div>
          {#each draft.rows as row, index (keys[index])}
            {@const key = keys[index]}
            {@const number = String(index + 1)}
            {@const error = rowError(index)}
            {@const errorId = `${uid}-error-${key}`}
            <div class="row" role="group" aria-label={label("gc.row", { number })}>
              <input
                class="control"
                type="text"
                aria-label={label("gc.row.name", { number })}
                autocomplete="off"
                maxlength={MAX_NAME}
                bind:value={row.name}
              />
              <input
                class="control"
                id={`${uid}-grade-${key}`}
                type="text"
                aria-label={label("gc.row.grade", { number })}
                aria-invalid={error?.field === "grade" ? "true" : undefined}
                aria-describedby={error ? errorId : undefined}
                autocomplete="off"
                spellcheck="false"
                maxlength={MAX_GRADE_TEXT}
                bind:value={row.grade}
              />
              <input
                class="control"
                type="text"
                inputmode="decimal"
                aria-label={label("gc.row.weight", { number })}
                aria-invalid={error?.field === "weight" ? "true" : undefined}
                aria-describedby={error ? errorId : undefined}
                autocomplete="off"
                spellcheck="false"
                maxlength={MAX_NUMBER_TEXT}
                bind:value={row.weight}
              />
              <Button
                variant="ghost"
                icon={X}
                label={label("gc.row.remove", { number })}
                disabled={draft.rows.length <= 1}
                onclick={() => removeRow(index)}
              />
              <p class="row-error" id={errorId} aria-live="polite">{error?.message ?? ""}</p>
            </div>
          {/each}
        </div>
        <div>
          <Button
            variant="secondary"
            icon={Plus}
            disabled={draft.rows.length >= MAX_ROWS}
            onclick={addRow}>{label("gc.addRow")}</Button
          >
        </div>
      </fieldset>
    {:else}
      <div class="final">
        <Field
          type="text"
          id={`${uid}-current`}
          label={label("gc.current")}
          hint={label("gc.current.hint")}
          error={finalError("current")}
          required
          inputmode="decimal"
          autocomplete="off"
          maxlength={MAX_NUMBER_TEXT}
          bind:value={draft.current}
        />
        <Field
          type="text"
          label={label("gc.finalWeight")}
          hint={label("gc.finalWeight.hint")}
          error={finalError("finalWeight")}
          required
          inputmode="decimal"
          autocomplete="off"
          maxlength={MAX_NUMBER_TEXT}
          bind:value={draft.finalWeight}
        />
        <Field
          type="text"
          label={label("gc.target")}
          hint={label("gc.target.hint")}
          error={finalError("target")}
          required
          inputmode="decimal"
          autocomplete="off"
          maxlength={MAX_NUMBER_TEXT}
          bind:value={draft.target}
        />
      </div>
    {/if}
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{label("gc.result")}</h2>
    {#if course?.ok}
      {@const view = course.view}
      <dl class="figures">
        <div class="main">
          <dt>{label("gc.course.grade")}</dt>
          <dd data-result="grade">{view.percent}</dd>
        </div>
        <div>
          <dt>{label("gc.course.letter")}</dt>
          <dd data-result="letter">{view.letter}</dd>
        </div>
        <div>
          <dt>{label("gc.course.points")}</dt>
          <dd data-result="points">{view.points}</dd>
        </div>
      </dl>
      {#if view.method === "equal"}
        <p class="note">{label("gc.course.equal")}</p>
      {:else if view.method === "points"}
        <p class="note">
          {label("gc.course.totalPoints", { earned: view.earned, possible: view.counted })}
        </p>
      {:else}
        <p class="note">{label("gc.course.weight", { counted: view.counted })}</p>
      {/if}
      {#if view.pendingWeight}
        <p class="note">{label("gc.course.pending", { pending: view.pendingWeight })}</p>
      {/if}
      {#if view.pendingShare !== null}
        <div>
          <Button variant="secondary" onclick={toFinal}>{label("gc.course.toFinal")}</Button>
        </div>
      {/if}
    {:else if final?.ok}
      {@const view = final.view}
      <dl class="figures">
        <div class="main">
          <dt>{label("gc.final.needed")}</dt>
          <dd data-result="needed">{view.needed.percent}</dd>
        </div>
      </dl>
      {#if view.needed.status === "above"}
        <p class="note" data-result="status">{label("gc.final.above")}</p>
      {:else if view.needed.status === "secured"}
        <p class="note" data-result="status">{label("gc.final.secured")}</p>
      {/if}
      <p class="note">{label("gc.final.range", { low: view.low, high: view.high })}</p>
      <table class="letters">
        <caption>{label("gc.final.letters")}</caption>
        <thead>
          <tr>
            <th scope="col">{label("gc.final.letter")}</th>
            <th scope="col">{label("gc.final.score")}</th>
          </tr>
        </thead>
        <tbody>
          {#each view.letters as { letter, needed } (letter)}
            <tr data-letter={letter}>
              <th scope="row">{letter}</th>
              <td>
                {#if needed.status === "above"}
                  {label("gc.final.letterAbove", { score: needed.percent })}
                {:else if needed.status === "secured"}
                  {label("gc.final.letterSecured")}
                {:else}
                  {needed.percent}
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="note">{(course && !course.ok && course.error) || t("ln.invalid", {}, locale)}</p>
    {/if}
  </section>
  <p class="visually-hidden" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="primary" icon={Copy} disabled={!valid} onclick={copyResult}
      >{label("gc.copyResult")}</Button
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
    .inputs,
    .final {
      display: grid;
      gap: var(--space-6);
    }

    .options {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
      column-gap: var(--space-4);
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
      grid-template-columns: minmax(0, 1fr) minmax(4.5rem, 6.5rem) minmax(4rem, 5.5rem) 2.75rem;
      column-gap: var(--space-2);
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
    }

    .main dd {
      font-size: var(--font-size-xl);
    }

    .letters {
      border-collapse: collapse;
      font-size: var(--font-size-sm);
    }

    .letters caption {
      padding-block-end: var(--space-2);
      font-weight: var(--font-weight-medium);
      text-align: start;
    }

    .letters th,
    .letters td {
      padding-block: var(--space-2);
      padding-inline: 0 var(--space-6);
      border-block-end: 1px solid var(--hairline);
      text-align: start;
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
