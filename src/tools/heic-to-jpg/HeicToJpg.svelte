<!--
  HEIC to JPG island. Added
  files are sorted by their first bytes at once: HEIC is ready to convert, a JPG, PNG or WebP gets
  the wrong-format message (linked to the image resizer once it is live), anything else the plain
  one. Format, quality and Convert form one row under the Dropzone (stacked when narrow); the
  quality slider stays in place, disabled for PNG, so switching format moves nothing. "Convert"
  runs the files it names, one at a time, in the HEIC Worker (createHeicClient, which starts on
  the first conversion and restarts itself after large files and failures) with the options of
  that moment; each row shows waiting, converting, the result with its notes, or a specific
  error. A converted file keeps its download after the options change; one line under Convert
  says so until the files are converted again. With nothing left to convert, the button reads
  "Converted" in a quiet disabled style. One button is primary at a time: Convert while it has
  work, then "Download all", or the only file's Download. Cancel stops the batch and the Worker.
  One converted file downloads alone, two or more also as one ZIP. Progress and outcomes go to one polite live region, at most every 5 s
  while running (runBatch's `announce`). Files never leave the page.
-->
<script lang="ts">
  import { FileImage } from "lucide";
  import { tick } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Dropzone from "../../components/core/Dropzone.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import { runBatch } from "../../lib/batch";
  import { saveBlob } from "../../lib/files/download";
  import { cancelled } from "../../lib/worker/protocol";
  import { createZip } from "../../lib/zip";
  import { createHeicClient } from "./client";
  import HeicRow from "./HeicRow.svelte";
  import { DEFAULT_OPTIONS, headKind, normalizeOptions, QUALITY_MAX, QUALITY_MIN } from "./logic";
  import {
    ACCEPT,
    addRows,
    CONCURRENCY,
    convertedFiles,
    convertible,
    convertLabel,
    downloadNames,
    initialPhase,
    isStale,
    MAX_FILE_BYTES,
    MAX_FILES,
    notHeicMessage,
    progressMessage,
    type Row,
    settledPhase,
    updateRow,
    zipName,
    zipOffer,
  } from "./state";

  interface Props {
    locale?: Locale;
    /** The image resizer's page; null while that tool is not live (the message has no link). */
    resizerHref?: string | null;
  }

  let { locale = i18nConfig.defaultLocale, resizerHref = null }: Props = $props();

  const uid = $props.id();
  const pickId = `${uid}-pick`;
  const addFirstId = `${uid}-add-first`;
  const staleId = `${uid}-stale`;
  const qualityHintId = `${uid}-quality-hint`;
  const removeId = (id: number) => `${uid}-remove-${id}`;
  const client = createHeicClient();

  let rows = $state.raw<Row[]>([]);
  let nextId = 1;
  let format = $state<string>(DEFAULT_OPTIONS.format);
  let percent = $state(Math.round(DEFAULT_OPTIONS.quality * 100));
  /** The running batch's button label, kept while the options change under it. */
  let running = $state<string | null>(null);
  let announcement = $state("");
  let skippedMessage = $state("");
  let zipStatus = $state("");
  let zipping = $state(false);
  let resultsHeading = $state<HTMLElement>();
  let actions = $state<HTMLElement>();
  let convertBox = $state<HTMLElement>();
  let adding: Promise<void> = Promise.resolve();
  let controller: AbortController | null = null;

  const options = $derived(normalizeOptions({ format, quality: percent / 100 }));
  const toConvert = $derived(convertible(rows, options));
  const offer = $derived(zipOffer(rows));
  const names = $derived(downloadNames(rows));
  const anyStale = $derived(rows.some((row) => isStale(row, options)));
  const convertedCount = $derived(rows.filter((row) => row.phase.kind === "converted").length);
  /** Nothing left to convert after a conversion: the button reads "Converted", not primary. */
  const done = $derived(running === null && toConvert.length === 0 && convertedCount > 0);
  /** Convert is the primary action while it has work, is running, or no file is added yet. */
  const convertLeads = $derived(running !== null || toConvert.length > 0 || rows.length === 0);
  const buttonLabel = $derived(
    running ??
      (done ? t("heic.convertDone", {}, locale) : convertLabel(toConvert, options.format, locale)),
  );
  const lossless = $derived(options.format === "png");
  const qualityText = $derived(t("heic.quality.value", { percent }, locale));

  async function announce(message: string): Promise<void> {
    // Cleared first so a repeated message is announced again.
    announcement = "";
    await tick();
    announcement = message;
  }

  /** Sorts files by content as they come, in the order they were added. */
  function addFiles(files: File[]): void {
    adding = adding.then(async () => {
      const kinds = await Promise.all(files.map((file) => headKind(file)));
      const result = addRows(
        rows,
        files.map((file, i) => ({ file, phase: initialPhase(kinds[i] ?? null) })),
        nextId,
      );
      nextId += files.length;
      rows = result.rows;
      skippedMessage =
        result.skipped === 0
          ? ""
          : t(
              `heic.skipped.${result.skipped === 1 ? "one" : "other"}`,
              { count: result.skipped, max: MAX_FILES },
              locale,
            );
      const refused = result.added.filter(
        (row) => row.phase.kind === "failed" && row.phase.code === "not-heic",
      ).length;
      if (refused > 0) await announce(notHeicMessage(refused, locale));
    });
  }

  async function convert(): Promise<void> {
    if (running || toConvert.length === 0) return;
    const batchOptions = options;
    const items = toConvert;
    const ids = items.map((row) => row.id);
    const queued = new Set(ids);
    // A converted file that is converted again keeps its old result if this run is cancelled.
    const before = new Map(items.map((row) => [row.id, row.phase]));
    rows = rows.map((row) =>
      queued.has(row.id) ? { ...row, phase: { kind: "queued" as const } } : row,
    );
    running = convertLabel(items, batchOptions.format, locale);
    controller = new AbortController();
    await runBatch(
      items,
      (row, context) =>
        // A file removed while waiting is skipped, not converted.
        rows.some((candidate) => candidate.id === row.id)
          ? client.convert(row.file, batchOptions, context.signal)
          : Promise.resolve(cancelled()),
      {
        concurrency: CONCURRENCY,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === "progress") {
            if (event.announce) announcement = progressMessage(event, locale);
            return;
          }
          const { item } = event;
          const id = ids[item.index];
          if (id === undefined || !rows.some((row) => row.id === id)) return;
          if (item.status === "running") {
            rows = updateRow(rows, id, { kind: "converting" });
          } else if (item.status === "done") {
            rows = updateRow(rows, id, {
              kind: "converted",
              result: item.value,
              options: batchOptions,
            });
          } else if (item.status === "failed" || item.status === "cancelled") {
            const settled = settledPhase(item, batchOptions.format);
            const previous = before.get(id);
            rows = updateRow(
              rows,
              id,
              settled.kind === "cancelled" && previous?.kind === "converted" ? previous : settled,
            );
          }
        },
      },
    );
    // Keyboard and screen-reader users land on the outcome, unless they have moved on.
    const focused = document.activeElement;
    const follow =
      !focused ||
      focused === document.body ||
      (convertBox?.contains(focused) ?? false) ||
      (actions?.contains(focused) ?? false);
    controller = null;
    running = null;
    if (follow && rows.length > 0) {
      await tick();
      resultsHeading?.focus();
    }
  }

  async function remove(id: number): Promise<void> {
    const index = rows.findIndex((row) => row.id === id);
    rows = rows.filter((row) => row.id !== id);
    zipStatus = "";
    // Focus stays in the list: the next file's Remove, the previous one, or the file picker.
    const next = rows[index] ?? rows[index - 1];
    await tick();
    document.getElementById(next ? removeId(next.id) : pickId)?.focus();
  }

  async function clear(): Promise<void> {
    controller?.abort();
    rows = [];
    zipStatus = "";
    skippedMessage = "";
    announcement = "";
    await tick();
    document.getElementById(pickId)?.focus();
  }

  function download(id: number): void {
    const row = rows.find((candidate) => candidate.id === id);
    const name = names.get(id);
    if (row?.phase.kind !== "converted" || name === undefined) return;
    saveBlob(row.phase.result.blob, name);
  }

  async function downloadZip(): Promise<void> {
    if (zipping || offer !== "ready") return;
    zipping = true;
    const files = convertedFiles(rows);
    const name = zipName(rows);
    zipStatus = t("heic.zip.preparing", { done: 0, total: files.length }, locale);
    const outcome = await createZip(files, {
      onProgress: (done, total) => {
        zipStatus = t("heic.zip.preparing", { done, total }, locale);
      },
    });
    zipping = false;
    if (!outcome.ok) {
      // Any failure: "Download all" is offered only within the ZIP limit (zipOffer, the same
      // sizes and limit createZip checks), so the message never needs to name the limit.
      zipStatus = t("heic.zip.failed", {}, locale);
      return;
    }
    saveBlob(outcome.value, name);
    zipStatus = t("heic.zip.done", { name }, locale);
  }
</script>

<div class="converter">
  <Dropzone
    icon={FileImage}
    id={pickId}
    label={t("heic.dropzone.label", {}, locale)}
    hint={t("heic.dropzone.hint", {}, locale)}
    accept={ACCEPT}
    typeLabel={t("heic.dropzone.types", {}, locale)}
    maxFiles={MAX_FILES}
    maxBytes={MAX_FILE_BYTES}
    onfiles={addFiles}
    {locale}
  />
  <p class="skipped" role="status">{skippedMessage}</p>

  <div class="options" data-options>
    <Field
      type="radio"
      segmented
      label={t("heic.format.label", {}, locale)}
      options={[
        { value: "jpeg", label: t("heic.format.jpeg", {}, locale) },
        { value: "png", label: t("heic.format.png", {}, locale) },
      ]}
      bind:value={format}
    />
    <!-- The hint sits under the slider, not between label and control, so the row's controls line
         up; the slider is described by it by hand, since Field links only a hint it renders. -->
    <Field label={t("heic.quality.label", {}, locale)}>
      {#snippet control(attrs)}
        <div class="quality">
          <input
            {...attrs}
            aria-describedby={qualityHintId}
            class="range"
            type="range"
            min={QUALITY_MIN * 100}
            max={QUALITY_MAX * 100}
            step="1"
            disabled={lossless}
            aria-valuetext={qualityText}
            bind:value={percent}
          />
          <!-- aria-live off: the slider's aria-valuetext already speaks each value once. -->
          <output for={attrs.id} class={["value", lossless && "muted"]} aria-live="off"
            >{lossless ? t("heic.quality.lossless", {}, locale) : qualityText}</output
          >
        </div>
        <p class="muted hint" id={qualityHintId}>{t("heic.quality.hint", {}, locale)}</p>
      {/snippet}
    </Field>
    <div class="convert" bind:this={convertBox}>
      <Button
        variant={done ? "secondary" : "primary"}
        class={done ? "done" : ""}
        loading={running !== null}
        disabled={running === null && toConvert.length === 0}
        aria-describedby={rows.length === 0 ? addFirstId : anyStale ? staleId : undefined}
        onclick={() => void convert()}>{buttonLabel}</Button
      >
      {#if rows.length === 0}
        <p class="muted hint" id={addFirstId}>{t("heic.addFirst", {}, locale)}</p>
      {:else if anyStale}
        <p class="muted hint" id={staleId}>{t("heic.stale", {}, locale)}</p>
      {/if}
    </div>
  </div>
  <!-- Before any conversion; follows the chosen format. -->
  <p class="note">{t(`heic.notice.${options.format}`, {}, locale)}</p>

  {#if rows.length > 0}
    <section class="files" aria-labelledby={`${uid}-files`}>
      <h2 id={`${uid}-files`} tabindex="-1" bind:this={resultsHeading}>
        {t("heic.files", {}, locale)}
      </h2>
      <div class="actions" bind:this={actions}>
        {#if running}
          <Button variant="secondary" onclick={() => controller?.abort()}
            >{t("heic.cancel", {}, locale)}</Button
          >
        {/if}
        {#if offer === "ready"}
          <Button
            variant={convertLeads ? "secondary" : "primary"}
            loading={zipping}
            onclick={() => void downloadZip()}>{t("heic.downloadZip", {}, locale)}</Button
          >
        {:else if offer === "too-large"}
          <p class="muted zip-note" data-zip-too-large>{t("heic.zipTooLarge", {}, locale)}</p>
        {/if}
        <Button variant="ghost" onclick={() => void clear()}>{t("heic.clear", {}, locale)}</Button>
      </div>
      <p class="note" role="status">{zipStatus}</p>
      <ul class="list">
        {#each rows as row (row.id)}
          <HeicRow
            {row}
            {locale}
            {resizerHref}
            downloadName={names.get(row.id) ?? null}
            primary={!convertLeads && offer !== "ready" && convertedCount === 1}
            removeId={removeId(row.id)}
            onremove={(id) => void remove(id)}
            ondownload={download}
          />
        {/each}
      </ul>
    </section>
  {/if}
  <p class="announcer" role="status" data-announcer>{announcement}</p>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .converter {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
      min-inline-size: 0;
    }

    .options,
    .files {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
    }

    /* Format, quality and Convert in one row when there is room (the breakpoint of the other
       tool islands, CompoundInterest and WorkedExample); stacked otherwise, Convert full width
       and last. Wide: one grid of three rows that every column shares through subgrid: labels
       (empty above Convert), controls centered on one line, hints. A label on two lines grows
       row 1 for all columns, so the controls stay aligned. The hint row keeps room for two lines,
       so the line under Convert appears and goes without moving anything. Each Field's empty
       error live region shares the hint cell. */
    @container (min-inline-size: 36rem) {
      .options {
        grid-template-columns: auto minmax(0, 1fr) auto;
        grid-template-rows:
          auto auto
          minmax(calc(var(--space-2) + 2 * var(--font-size-sm) * var(--line-height-body)), auto);
        gap: 0 var(--space-4);
      }

      .converter .options > :global(.field),
      .options > .convert {
        display: grid;
        grid-row: 1 / span 3;
        grid-template-rows: subgrid;
        gap: 0;
        align-items: center;
      }

      .converter .options > :global(.field > .label) {
        grid-row: 1;
        align-self: end;
      }

      .converter .options :global(.choices),
      .quality,
      .convert > :global(.btn) {
        grid-row: 2;
        margin-block-start: var(--space-1);
      }

      .converter .options :global(.error),
      .options .hint {
        grid-row: 3;
        grid-column: 1;
        align-self: start;
        margin-block-start: var(--space-2);
      }

      /* The line under the button wraps to the button's width, so it never widens the column
         and moves the slider. */
      .convert .hint {
        inline-size: 0;
        min-inline-size: 100%;
      }
    }

    @container not (min-inline-size: 36rem) {
      .options > .convert {
        justify-items: stretch;
      }
    }

    .quality {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }

    .value {
      flex: none;
      min-inline-size: 4ch;
      font-variant-numeric: tabular-nums;
    }

    .convert {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }

    /* "Converted": done, not unavailable, so not dimmed; quiet next to the primary action. */
    .convert :global(.btn.done:disabled) {
      color: var(--muted);
      background-color: transparent;
      border-color: var(--border-input);
      opacity: 1;
    }

    .muted,
    .note {
      color: var(--muted);
    }

    /* Where "Download all" would be, at a button's height, so nothing moves (ZIP over its limit). */
    .zip-note {
      display: flex;
      align-items: center;
      min-block-size: 2.5rem;
      margin: 0;
      font-size: var(--font-size-sm);
    }

    .hint {
      margin: 0;
      font-size: var(--font-size-sm);
    }

    h2 {
      margin: 0;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .list {
      display: grid;
      gap: var(--space-4);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .note,
    .skipped {
      margin: 0;
      font-size: var(--font-size-sm);
    }

    /* The quality slider's three rules. */
    .range {
      inline-size: 100%;
      block-size: 2.75rem;
      accent-color: var(--ink);
    }

    .announcer {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
