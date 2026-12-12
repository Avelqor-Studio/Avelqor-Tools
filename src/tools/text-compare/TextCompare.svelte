<!--
  Text compare's island: two text areas compared as they are typed (src/lib/text/compare.ts),
  the two options, the side-by-side or inline view of the differences with long unchanged
  stretches folded (compare-tool.ts), and Swap texts, Copy differences, Download differences and
  Clear texts. The texts are never written to the address or to storage, and never sent: a reload
  empties them. Long texts are compared once typing pauses, and the summary is announced to
  screen readers once typing pauses.
-->
<script lang="ts">
  import { ArrowLeftRight, Copy, Download, Eraser } from "lucide";
  import { onMount, tick } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import { saveBlob } from "../../lib/files/download";
  import {
    type CompareOptions,
    type Comparison,
    compareTexts,
    type Piece,
    type TimedOut,
  } from "../../lib/text/compare";
  import {
    type Cell,
    counted,
    countsView,
    DIFF_FILE,
    defaultOptions,
    diffText,
    inlineRows,
    sideRows,
    statusText,
    textMeta,
    type View,
  } from "./compare-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  /**
   * Texts longer than this together are compared once typing pauses rather than on every
   * keystroke. Two 10,000-character texts with a few changes compare in about 2 ms on a desktop
   * (measured in Node), so an estimated 10 ms on a slow phone, within a frame.
   */
  const LONG_TEXT = 20_000;
  /** Below this width the side-by-side columns are too narrow to read, so the inline view opens. */
  const SIDE_MIN_PX = 640;

  let original = $state("");
  let changed = $state("");
  let options = $state<CompareOptions>(defaultOptions());
  let view = $state<View>("side");
  let result = $state<Comparison | TimedOut | null>(null);
  /** The folded stretches the reader opened, by block index; a new comparison closes them. */
  let open = $state(new Set<number>());
  let status = $state("");
  let edited = $state(false);
  let announcement = $state("");
  let root: HTMLDivElement | undefined = $state();
  let scroller: HTMLDivElement | undefined = $state();
  /** The inputs `result` was computed from, so Copy and Download can reuse it. */
  let resultFor: { a: string; b: string; options: CompareOptions } | null = null;

  const compared = $derived(result?.status === "done" && !result.identical ? result : null);
  const counts = $derived(result?.status === "done" ? countsView(result, locale) : null);
  const message = $derived(statusText(result, { original, changed }, options, locale));
  // Only the chosen view is built.
  const side = $derived(compared !== null && view === "side" ? sideRows(compared, open) : []);
  const inline = $derived(compared !== null && view === "inline" ? inlineRows(compared, open) : []);

  // Nothing is compared while a box is empty: every line of the other text would show as
  // removed or added, and a long text pasted first would render all of its lines.
  function run(a: string, b: string, chosen: CompareOptions): Comparison | TimedOut | null {
    if (a === "" || b === "") return null;
    return compareTexts(a, b, chosen);
  }

  $effect(() => {
    const a = original;
    const b = changed;
    const chosen = { ...options };
    const apply = () => {
      result = run(a, b, chosen);
      resultFor = { a, b, options: chosen };
      open = new Set();
    };
    if (a.length + b.length < LONG_TEXT) {
      apply();
      return;
    }
    const timer = setTimeout(apply, 300);
    return () => clearTimeout(timer);
  });

  // After an edit, the summary is announced once, when typing pauses.
  $effect(() => {
    const text = message;
    if (!edited) return;
    const timer = setTimeout(() => {
      announcement = text;
    }, 1000);
    return () => clearTimeout(timer);
  });

  onMount(() => {
    if (root && root.clientWidth < SIDE_MIN_PX) view = "inline";
  });

  /** Any edit makes a copied or saved result out of date. */
  function touched(): void {
    status = "";
    edited = true;
  }

  function swap(): void {
    [original, changed] = [changed, original];
    touched();
  }

  function clear(): void {
    original = "";
    changed = "";
    touched();
    document.getElementById(`${uid}-original`)?.focus();
  }

  async function unfold(block: number): Promise<void> {
    open = new Set([...open, block]);
    // The button is gone: keep focus in the differences rather than dropping it to the page.
    await tick();
    scroller?.focus();
  }

  /**
   * The comparison of the texts as they are now: the shown one when it is up to date, otherwise
   * compared now, so a long text's pending comparison is never copied out of date. With nothing
   * to copy, the status says why: a box is empty, the time limit, or no differences.
   */
  function current(): string | null {
    const fresh =
      resultFor &&
      resultFor.a === original &&
      resultFor.b === changed &&
      resultFor.options.ignoreCase === options.ignoreCase &&
      resultFor.options.ignoreSpaces === options.ignoreSpaces
        ? result
        : run(original, changed, options);
    const text = diffText(fresh);
    if (text === null) {
      status =
        fresh?.status === "done"
          ? t("tx.nothing", {}, locale)
          : statusText(fresh, { original, changed }, options, locale);
    }
    return text;
  }

  async function copyDiff(): Promise<void> {
    const text = current();
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      status = t("tx.copied", {}, locale);
    } catch {
      status = t("tx.copyFailed", {}, locale);
    }
  }

  function download(): void {
    const text = current();
    if (text === null) return;
    saveBlob(new Blob([text], { type: "text/x-diff;charset=utf-8" }), DIFF_FILE);
    status = t("tx.downloaded", { file: DIFF_FILE }, locale);
  }
</script>

{#snippet text(cell: Cell, tag: "del" | "ins")}
  {#if cell.pieces === null}{cell.text}{:else}{#each cell.pieces as piece, i (i)}{@render mark(
        piece,
        tag,
      )}{/each}{/if}
{/snippet}

{#snippet mark(piece: Piece, tag: "del" | "ins")}
  {#if !piece.changed}{piece.text}{:else if tag === "del"}<del class="mark">{piece.text}</del
    >{:else}<ins class="mark">{piece.text}</ins>{/if}
{/snippet}

{#snippet sign(kind: "removed" | "added")}
  <td class="sign {kind}"
    ><span aria-hidden="true">{kind === "removed" ? "−" : "+"}</span><span class="hidden"
      >{t(kind === "removed" ? "tx.mark.removed" : "tx.mark.added", {}, locale)}</span
    ></td
  >
{/snippet}

{#snippet fold(block: number, count: number, span: number)}
  <tr class="fold">
    <td colspan={span}>
      <Button variant="ghost" size="sm" onclick={() => unfold(block)}
        >{counted("tx.fold", count, locale)}</Button
      >
    </td>
  </tr>
{/snippet}

<div class="compare" bind:this={root} oninput={touched}>
  <div class="texts">
    <div class="text">
      <Field
        type="textarea"
        id={`${uid}-original`}
        label={t("tx.original", {}, locale)}
        hint={t("tx.text.hint", {}, locale)}
        rows={10}
        dir="auto"
        autocomplete="off"
        spellcheck="false"
        bind:value={original}
      />
      <p class="meta" data-meta="original">{textMeta(original, locale)}</p>
    </div>
    <div class="text">
      <Field
        type="textarea"
        id={`${uid}-changed`}
        label={t("tx.changed", {}, locale)}
        hint={t("tx.text.hint", {}, locale)}
        rows={10}
        dir="auto"
        autocomplete="off"
        spellcheck="false"
        bind:value={changed}
      />
      <p class="meta" data-meta="changed">{textMeta(changed, locale)}</p>
    </div>
  </div>

  <div class="controls">
    <fieldset class="options">
      <legend>{t("tx.options", {}, locale)}</legend>
      <Field
        type="checkbox"
        label={t("tx.ignoreCase", {}, locale)}
        bind:checked={options.ignoreCase}
      />
      <Field
        type="checkbox"
        label={t("tx.ignoreSpaces", {}, locale)}
        hint={t("tx.ignoreSpaces.hint", {}, locale)}
        bind:checked={options.ignoreSpaces}
      />
    </fieldset>
    <Field
      type="radio"
      segmented
      label={t("tx.view", {}, locale)}
      options={[
        { value: "side", label: t("tx.view.side", {}, locale) },
        { value: "inline", label: t("tx.view.inline", {}, locale) },
      ]}
      bind:value={() => view, (value) => (view = value as View)}
    />
  </div>

  <div class="actions">
    <Button variant="secondary" icon={ArrowLeftRight} onclick={swap}
      >{t("tx.swap", {}, locale)}</Button
    >
    <Button variant="secondary" icon={Copy} onclick={copyDiff}>{t("tx.copy", {}, locale)}</Button>
    <Button variant="secondary" icon={Download} onclick={download}
      >{t("tx.download", {}, locale)}</Button
    >
    <Button variant="ghost" icon={Eraser} onclick={clear}>{t("tx.clear", {}, locale)}</Button>
    <p class="status" role="status">{status}</p>
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("tx.result", {}, locale)}</h2>
    <dl class="summary">
      <div class="item">
        <dt>{t("tx.removed", {}, locale)}</dt>
        <dd class="figures" data-result="removed">{counts?.removed ?? "0"}</dd>
      </div>
      <div class="item">
        <dt>{t("tx.added", {}, locale)}</dt>
        <dd class="figures" data-result="added">{counts?.added ?? "0"}</dd>
      </div>
      <div class="item">
        <dt>{t("tx.unchanged", {}, locale)}</dt>
        <dd class="figures" data-result="unchanged">{counts?.unchanged ?? "0"}</dd>
      </div>
    </dl>
    <p class="message" data-result="message">{message}</p>
    <p class="note">{t("tx.result.note", {}, locale)}</p>

    {#if compared !== null}
      <!-- Focusable, so the differences scroll by keyboard where the browser does not make a
           scroll box focusable (Safari). -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="scroll"
        role="region"
        aria-label={t("tx.table", {}, locale)}
        tabindex="0"
        bind:this={scroller}
      >
        {#if view === "side"}
          <table class="diff side" data-view="side">
            <!-- Column widths: the header is visually hidden and a fold row may come first. -->
            <colgroup>
              <col class="c-num" /><col class="c-sign" /><col />
              <col class="c-num" /><col class="c-sign" /><col />
            </colgroup>
            <thead class="hidden">
              <tr>
                <th scope="col">{t("tx.col.oldLine", {}, locale)}</th>
                <th scope="col">{t("tx.col.change", {}, locale)}</th>
                <th scope="col">{t("tx.col.oldText", {}, locale)}</th>
                <th scope="col">{t("tx.col.newLine", {}, locale)}</th>
                <th scope="col">{t("tx.col.change", {}, locale)}</th>
                <th scope="col">{t("tx.col.newText", {}, locale)}</th>
              </tr>
            </thead>
            <tbody>
              {#each side as row, i (i)}
                {#if row.kind === "fold"}
                  {@render fold(row.block, row.count, 6)}
                {:else if row.kind === "same"}
                  <tr>
                    <td class="num">{row.left.line}</td>
                    <td class="sign"></td>
                    <td class="line">{row.left.text}</td>
                    <td class="num">{row.right.line}</td>
                    <td class="sign"></td>
                    <td class="line">{row.right.text}</td>
                  </tr>
                {:else}
                  <tr>
                    {#if row.left}
                      <td class="num removed">{row.left.line}</td>
                      {@render sign("removed")}
                      <td class="line removed" data-side="old">{@render text(row.left, "del")}</td>
                    {:else}
                      <td class="num empty"></td>
                      <td class="sign empty"></td>
                      <td class="line empty"></td>
                    {/if}
                    {#if row.right}
                      <td class="num added">{row.right.line}</td>
                      {@render sign("added")}
                      <td class="line added" data-side="new">{@render text(row.right, "ins")}</td>
                    {:else}
                      <td class="num empty"></td>
                      <td class="sign empty"></td>
                      <td class="line empty"></td>
                    {/if}
                  </tr>
                {/if}
              {/each}
            </tbody>
          </table>
        {:else}
          <table class="diff inline" data-view="inline">
            <colgroup>
              <col class="c-num" /><col class="c-num" /><col class="c-sign" /><col />
            </colgroup>
            <thead class="hidden">
              <tr>
                <th scope="col">{t("tx.col.oldLine", {}, locale)}</th>
                <th scope="col">{t("tx.col.newLine", {}, locale)}</th>
                <th scope="col">{t("tx.col.change", {}, locale)}</th>
                <th scope="col">{t("tx.col.text", {}, locale)}</th>
              </tr>
            </thead>
            <tbody>
              {#each inline as row, i (i)}
                {#if row.kind === "fold"}
                  {@render fold(row.block, row.count, 4)}
                {:else if row.kind === "same"}
                  <tr>
                    <td class="num">{row.old}</td>
                    <td class="num">{row.new}</td>
                    <td class="sign"></td>
                    <td class="line">{row.text}</td>
                  </tr>
                {:else if row.kind === "removed"}
                  <tr>
                    <td class="num removed">{row.cell.line}</td>
                    <td class="num removed"></td>
                    {@render sign("removed")}
                    <td class="line removed" data-side="old">{@render text(row.cell, "del")}</td>
                  </tr>
                {:else}
                  <tr>
                    <td class="num added"></td>
                    <td class="num added">{row.cell.line}</td>
                    {@render sign("added")}
                    <td class="line added" data-side="new">{@render text(row.cell, "ins")}</td>
                  </tr>
                {/if}
              {/each}
            </tbody>
          </table>
        {/if}
      </div>
    {/if}
  </section>
  <p class="hidden" role="status" data-announcer>{announcement}</p>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .compare {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .texts {
      display: grid;
      gap: var(--space-6);
    }

    @container (min-inline-size: 48rem) {
      .texts {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .text {
      display: grid;
      gap: var(--space-2);
      align-content: start;
      min-inline-size: 0;
    }

    .compare :global(textarea) {
      min-block-size: 12rem;
    }

    .meta,
    .note {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: start;
      gap: var(--space-4) var(--space-8);
    }

    .options {
      display: grid;
      gap: var(--space-3);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .options > legend {
      margin-block-end: var(--space-2);
      padding: 0;
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-bold);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .status {
      font-size: var(--font-size-sm);
    }

    .results {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--space-4);
      padding: var(--space-6);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .summary {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-4);
      margin: 0;
    }

    .item {
      display: grid;
      gap: var(--space-1);
      align-content: start;
    }

    dt {
      font-weight: var(--font-weight-medium);
    }

    dd {
      margin: 0;
    }

    .figures {
      font-size: var(--font-size-xl);
      font-weight: var(--font-weight-extrabold);
    }

    .message {
      font-weight: var(--font-weight-bold);
    }

    .scroll {
      min-inline-size: 0;
      max-block-size: 80vh;
      overflow: auto;
      border: 1px solid var(--hairline);
      border-radius: var(--r-control);
    }

    .diff {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-family: var(--font-mono);
      font-size: var(--font-size-sm);
      line-height: var(--line-height-body);
    }

    .diff td {
      padding-block: 0;
      padding-inline: var(--space-2);
      vertical-align: top;
    }

    .num {
      color: var(--muted);
      text-align: end;
      font-variant-numeric: tabular-nums;
      user-select: none;
    }

    .sign {
      padding-inline: 0;
      text-align: center;
      font-weight: var(--font-weight-bold);
      user-select: none;
    }

    .c-num {
      inline-size: 3.5rem;
    }

    .c-sign {
      inline-size: 1.5rem;
    }

    @container (max-inline-size: 40rem) {
      .c-num {
        inline-size: 2.75rem;
      }
    }

    .line {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .side .line:nth-child(3) {
      border-inline-end: 1px solid var(--hairline);
    }

    .removed {
      background-color: var(--diff-removed-bg);
    }

    .added {
      background-color: var(--diff-added-bg);
    }

    .sign.removed {
      color: var(--danger);
    }

    .sign.added {
      color: var(--success);
    }

    .empty {
      background-color: var(--tint);
    }

    /* Changed words: a stronger fill, and struck through or underlined, so color is never the
       only sign. */
    .mark {
      color: inherit;
      text-decoration-thickness: 1px;
    }

    del.mark {
      background-color: var(--diff-removed-mark);
      text-decoration-line: line-through;
    }

    ins.mark {
      background-color: var(--diff-added-mark);
      text-decoration-line: underline;
      text-underline-offset: 0.2em;
    }

    .fold td {
      padding-block: var(--space-1);
      background-color: var(--tint);
      text-align: center;
      font-family: var(--font-sans);
    }

    .hidden {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
