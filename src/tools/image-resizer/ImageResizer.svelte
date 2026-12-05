<!--
  Image resizer island. Added files are
  sorted by their first bytes at once: JPG, PNG and WebP are ready, HEIC and anything else get a
  specific message. The mode (pixels with the proportions lock, percentage, fit within, crop to
  fill) sets which size fields show; with the lock on, the side typed last leads and the other
  reads "Auto", since every image in the batch keeps its own proportions. Fit and fill offer the
  content file's presets. Format, quality and Resize form one row as in HEIC to JPG;
  WebP is offered only where the canvas writes it. "Resize" runs the files it names,
  one at a time, in the resizer's Worker (createResizerClient, started on the first file) with
  the settings of that moment; each row shows waiting, resizing, before → after with its notes,
  or a specific error. A resized file keeps its download after the settings change; one line
  under Resize says so. One button is primary at a time, as in HEIC to JPG. Progress and
  outcomes go to one polite live region. Files never leave the page.
-->
<script lang="ts">
  import { FileImage } from "lucide";
  import { onMount, tick } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Dropzone from "../../components/core/Dropzone.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import { runBatch } from "../../lib/batch";
  import { saveBlob } from "../../lib/files/download";
  import { canvasEncodes } from "../../lib/image/detect";
  import { cancelled } from "../../lib/worker/protocol";
  import { createZip } from "../../lib/zip";
  import { createResizerClient } from "./client";
  import { MAX_SIDE, PERCENT_MAX, PERCENT_MIN, type ResizeMode } from "./logic";
  import {
    DEFAULT_OUTPUT,
    normalizeOutput,
    QUALITY_MAX,
    QUALITY_MIN,
    RESIZER_ACCEPT,
  } from "./pipeline";
  import ResizerRow from "./ResizerRow.svelte";
  import {
    ACCEPT,
    addRows,
    CONCURRENCY,
    DEFAULT_FORM,
    downloadNames,
    fieldError,
    initialPhase,
    isStale,
    MAX_FILE_BYTES,
    MAX_FILES,
    type Preset,
    presetIndex,
    progressMessage,
    refusedMessage,
    resizedFiles,
    type Row,
    type RunKey,
    runLabel,
    runnable,
    settingsOf,
    settledPhase,
    skippedMessage,
    updateRow,
    zipName,
    zipOffer,
  } from "./state";

  interface Props {
    locale?: Locale;
    /** Stable sizes from the content file, each with a reviewed date there. */
    presets?: readonly Preset[];
  }

  let { locale = i18nConfig.defaultLocale, presets = [] }: Props = $props();

  const uid = $props.id();
  const pickId = `${uid}-pick`;
  const addFirstId = `${uid}-add-first`;
  const fixId = `${uid}-fix`;
  const staleId = `${uid}-stale`;
  const qualityHintId = `${uid}-quality-hint`;
  const removeId = (id: number) => `${uid}-remove-${id}`;
  const client = createResizerClient();

  let rows = $state.raw<Row[]>([]);
  let nextId = 1;
  let mode = $state<string>(DEFAULT_FORM.mode);
  let width = $state<number | null>(DEFAULT_FORM.width);
  let height = $state<number | null>(DEFAULT_FORM.height);
  let lock = $state(DEFAULT_FORM.lock);
  let side = $state(DEFAULT_FORM.side);
  let percent = $state<number | null>(DEFAULT_FORM.percent);
  let format = $state<string>(DEFAULT_OUTPUT.format);
  let quality = $state(Math.round(DEFAULT_OUTPUT.quality * 100));
  /** WebP output: detected after hydration; the server render leaves it out. */
  let webp = $state(false);
  let running = $state<string | null>(null);
  let announcement = $state("");
  let skipped = $state("");
  let zipStatus = $state("");
  let zipping = $state(false);
  let resultsHeading = $state<HTMLElement>();
  let actions = $state<HTMLElement>();
  let runBox = $state<HTMLElement>();
  let adding: Promise<void> = Promise.resolve();
  let controller: AbortController | null = null;

  onMount(() => {
    webp = canvasEncodes("webp");
  });

  const form = $derived({ mode: mode as ResizeMode, width, height, lock, side, percent });
  const settings = $derived(settingsOf(form));
  const output = $derived(normalizeOutput({ format, quality: quality / 100 }));
  const key = $derived<RunKey | null>(settings ? { settings, output } : null);
  const toRun = $derived(key ? runnable(rows, key) : []);
  const offer = $derived(zipOffer(rows));
  const names = $derived(downloadNames(rows));
  const anyStale = $derived(key !== null && rows.some((row) => isStale(row, key)));
  const resizedCount = $derived(rows.filter((row) => row.phase.kind === "resized").length);
  const done = $derived(running === null && key !== null && toRun.length === 0 && resizedCount > 0);
  const runLeads = $derived(running !== null || toRun.length > 0 || rows.length === 0);
  const buttonLabel = $derived(
    running ?? (done ? t("resize.done", {}, locale) : runLabel(toRun, locale)),
  );
  const lossless = $derived(output.format === "png");
  const qualityText = $derived(t("image.quality.value", { percent: quality }, locale));
  const boxed = $derived(mode === "fit" || mode === "fill");
  const locked = $derived(mode === "pixels" && lock);
  const modeHint = $derived(
    mode === "pixels"
      ? t(lock ? "resize.modeHint.pixels.lock" : "resize.modeHint.pixels.free", {}, locale)
      : t(`resize.modeHint.${mode as Exclude<ResizeMode, "pixels">}`, {}, locale),
  );
  const presetValue = $derived(String(presetIndex(presets, form)));
  const formats = $derived([
    { value: "same", label: t("resize.format.same", {}, locale) },
    { value: "jpeg", label: t("image.format.jpeg", {}, locale) },
    { value: "png", label: t("image.format.png", {}, locale) },
    ...(webp ? [{ value: "webp", label: t("image.format.webp", {}, locale) }] : []),
  ]);
  const describedBy = $derived(
    rows.length === 0 ? addFirstId : settings === null ? fixId : anyStale ? staleId : undefined,
  );

  /** With the lock on, the side typed leads and the other reads "Auto". */
  function typed(which: "width" | "height"): void {
    if (!locked) return;
    side = which;
    if (which === "width") height = null;
    else width = null;
  }

  function toggleLock(): void {
    if (!lock) return;
    // Turned on: keep one side, the one typed last when both are set.
    side = width === null ? "height" : height === null ? "width" : side;
    if (side === "width") height = null;
    else width = null;
  }

  function applyPreset(value: string): void {
    const preset = presets[Number(value)];
    if (!preset) return;
    width = preset.width;
    height = preset.height;
  }

  async function announce(message: string): Promise<void> {
    // Cleared first so a repeated message is announced again.
    announcement = "";
    await tick();
    announcement = message;
  }

  /** Sorts files by content as they come, in the order they were added. */
  function addFiles(files: File[]): void {
    adding = adding.then(async () => {
      const phases = await Promise.all(files.map((file) => initialPhase(file)));
      const result = addRows(
        rows,
        files.map((file, i) => ({ file, phase: phases[i] ?? { kind: "ready" as const } })),
        nextId,
      );
      nextId += files.length;
      rows = result.rows;
      skipped = skippedMessage(result.skipped, locale);
      const refused = result.added.filter((row) => row.phase.kind === "failed").length;
      if (refused > 0) await announce(refusedMessage(refused, locale));
    });
  }

  async function resize(): Promise<void> {
    if (running || !key || toRun.length === 0) return;
    const runKey = key;
    const items = toRun;
    const ids = items.map((row) => row.id);
    const queued = new Set(ids);
    // A resized file that is resized again keeps its old result if this run is cancelled.
    const before = new Map(items.map((row) => [row.id, row.phase]));
    rows = rows.map((row) =>
      queued.has(row.id) ? { ...row, phase: { kind: "queued" as const } } : row,
    );
    running = runLabel(items, locale);
    controller = new AbortController();
    await runBatch(
      items,
      (row, context) =>
        // A file removed while waiting is skipped, not resized.
        rows.some((candidate) => candidate.id === row.id)
          ? client.process(
              {
                file: row.file,
                accept: RESIZER_ACCEPT,
                params: runKey.settings,
                output: runKey.output,
              },
              context.signal,
            )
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
            rows = updateRow(rows, id, { kind: "resizing" });
          } else if (item.status === "done") {
            rows = updateRow(rows, id, { kind: "resized", result: item.value, key: runKey });
          } else if (item.status === "failed" || item.status === "cancelled") {
            const settled = settledPhase(item, runKey);
            const previous = before.get(id);
            rows = updateRow(
              rows,
              id,
              settled.kind === "cancelled" && previous?.kind === "resized" ? previous : settled,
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
      (runBox?.contains(focused) ?? false) ||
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
    skipped = "";
    announcement = "";
    await tick();
    document.getElementById(pickId)?.focus();
  }

  function download(id: number): void {
    const row = rows.find((candidate) => candidate.id === id);
    const name = names.get(id);
    if (row?.phase.kind !== "resized" || name === undefined) return;
    saveBlob(row.phase.result.blob, name);
  }

  async function downloadZip(): Promise<void> {
    if (zipping || offer !== "ready") return;
    zipping = true;
    const files = resizedFiles(rows);
    const name = zipName();
    zipStatus = t("image.zip.preparing", { done: 0, total: files.length }, locale);
    const outcome = await createZip(files, {
      onProgress: (done, total) => {
        zipStatus = t("image.zip.preparing", { done, total }, locale);
      },
    });
    zipping = false;
    if (!outcome.ok) {
      zipStatus = t("image.zip.failed", {}, locale);
      return;
    }
    saveBlob(outcome.value, name);
    zipStatus = t("image.zip.done", { name }, locale);
  }
</script>

<div class="resizer">
  <Dropzone
    icon={FileImage}
    id={pickId}
    label={t("resize.dropzone.label", {}, locale)}
    hint={t("resize.dropzone.hint", {}, locale)}
    accept={ACCEPT}
    typeLabel={t("resize.dropzone.types", {}, locale)}
    maxFiles={MAX_FILES}
    maxBytes={MAX_FILE_BYTES}
    onfiles={addFiles}
    {locale}
  />
  <p class="skipped" role="status">{skipped}</p>

  <div class="settings" data-settings>
    <Field
      type="radio"
      segmented
      label={t("resize.mode.label", {}, locale)}
      hint={modeHint}
      options={[
        { value: "pixels", label: t("resize.mode.pixels", {}, locale) },
        { value: "percent", label: t("resize.mode.percent", {}, locale) },
        { value: "fit", label: t("resize.mode.fit", {}, locale) },
        { value: "fill", label: t("resize.mode.fill", {}, locale) },
      ]}
      bind:value={mode}
    />

    {#if mode === "percent"}
      <div class="size">
        <Field
          type="number"
          label={t("resize.percent", {}, locale)}
          hint={percent !== null && percent > 100 ? t("resize.enlargeHint", {}, locale) : undefined}
          error={fieldError("percent", percent, locale)}
          inputmode="numeric"
          min={PERCENT_MIN}
          max={PERCENT_MAX}
          step="1"
          bind:value={percent}
        />
      </div>
    {:else}
      <div class="size">
        <Field
          type="number"
          label={t("resize.width", {}, locale)}
          error={fieldError("side", width, locale)}
          placeholder={locked && side === "height" ? t("resize.auto", {}, locale) : undefined}
          inputmode="numeric"
          min={1}
          max={MAX_SIDE}
          step="1"
          oninput={() => typed("width")}
          bind:value={width}
        />
        <Field
          type="number"
          label={t("resize.height", {}, locale)}
          error={fieldError("side", height, locale)}
          placeholder={locked && side === "width" ? t("resize.auto", {}, locale) : undefined}
          inputmode="numeric"
          min={1}
          max={MAX_SIDE}
          step="1"
          oninput={() => typed("height")}
          bind:value={height}
        />
        {#if mode === "pixels"}
          <Field
            type="checkbox"
            class="lock"
            label={t("resize.lock", {}, locale)}
            onchange={toggleLock}
            bind:checked={lock}
          />
        {:else if boxed && presets.length > 0}
          <Field
            type="select"
            label={t("resize.preset.label", {}, locale)}
            value={presetValue}
            onchange={(event: Event) =>
              applyPreset((event.currentTarget as HTMLSelectElement).value)}
            options={[
              { value: "-1", label: t("resize.preset.custom", {}, locale) },
              ...presets.map((preset, i) => ({
                value: String(i),
                label: t(
                  "resize.preset.option",
                  { label: preset.label, width: preset.width, height: preset.height },
                  locale,
                ),
              })),
            ]}
          />
        {/if}
      </div>
    {/if}
  </div>

  <div class="options" data-options>
    <Field
      type="select"
      label={t("image.format.label", {}, locale)}
      options={formats}
      bind:value={format}
    />
    <!-- The hint sits under the slider, as in HEIC to JPG, so the row's controls line up. -->
    <Field label={t("image.quality.label", {}, locale)}>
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
            bind:value={quality}
          />
          <!-- aria-live off: the slider's aria-valuetext already speaks each value once. -->
          <output for={attrs.id} class={["value", lossless && "muted"]} aria-live="off"
            >{lossless ? t("image.quality.lossless", {}, locale) : qualityText}</output
          >
        </div>
        <p class="muted hint" id={qualityHintId}>{t("image.quality.hint", {}, locale)}</p>
      {/snippet}
    </Field>
    <div class="run" bind:this={runBox}>
      <Button
        variant={done ? "secondary" : "primary"}
        class={done ? "done" : ""}
        loading={running !== null}
        disabled={running === null && toRun.length === 0}
        aria-describedby={describedBy}
        onclick={() => void resize()}>{buttonLabel}</Button
      >
      {#if rows.length === 0}
        <p class="muted hint" id={addFirstId}>{t("resize.addFirst", {}, locale)}</p>
      {:else if settings === null}
        <p class="muted hint" id={fixId}>{t("resize.fixSettings", {}, locale)}</p>
      {:else if anyStale}
        <p class="muted hint" id={staleId}>{t("resize.stale", {}, locale)}</p>
      {/if}
    </div>
  </div>
  <!-- No metadata, and transparency → white for JPG: said before any resize. -->
  <p class="note">
    {t(output.format === "jpeg" ? "resize.notice.jpeg" : "resize.notice", {}, locale)}
  </p>

  {#if rows.length > 0}
    <section class="files" aria-labelledby={`${uid}-files`}>
      <h2 id={`${uid}-files`} tabindex="-1" bind:this={resultsHeading}>
        {t("image.files", {}, locale)}
      </h2>
      <div class="actions" bind:this={actions}>
        {#if running}
          <Button variant="secondary" onclick={() => controller?.abort()}
            >{t("image.cancel", {}, locale)}</Button
          >
        {/if}
        {#if offer === "ready"}
          <Button
            variant={runLeads ? "secondary" : "primary"}
            loading={zipping}
            onclick={() => void downloadZip()}>{t("image.downloadZip", {}, locale)}</Button
          >
        {:else if offer === "too-large"}
          <p class="muted zip-note" data-zip-too-large>{t("image.zipTooLarge", {}, locale)}</p>
        {/if}
        <Button variant="ghost" onclick={() => void clear()}>{t("image.clear", {}, locale)}</Button>
      </div>
      <p class="note" role="status">{zipStatus}</p>
      <ul class="list">
        {#each rows as row (row.id)}
          <ResizerRow
            {row}
            {locale}
            downloadName={names.get(row.id) ?? null}
            primary={!runLeads && offer !== "ready" && resizedCount === 1}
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
    .resizer {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
      min-inline-size: 0;
    }

    .settings,
    .options,
    .files {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
    }

    .settings {
      gap: var(--space-2);
    }

    /* Width, height and the lock or presets side by side when there is room; each field keeps
       its own error line under it. */
    .size {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
      gap: var(--space-4);
      align-items: start;
      margin-block-start: var(--space-2);
    }

    /* The lock sits on the inputs' line, below where their labels are. */
    .size :global(.lock) {
      align-self: center;
    }

    /* Format, quality and Resize in one row when there is room, as in HEIC to JPG's island. */
    @container (min-inline-size: 36rem) {
      .options {
        grid-template-columns: minmax(0, 12rem) minmax(0, 1fr) auto;
        grid-template-rows:
          auto auto
          minmax(calc(var(--space-2) + 2 * var(--font-size-sm) * var(--line-height-body)), auto);
        gap: 0 var(--space-4);
      }

      .resizer .options > :global(.field),
      .options > .run {
        display: grid;
        grid-row: 1 / span 3;
        grid-template-rows: subgrid;
        gap: 0;
        align-items: center;
      }

      .resizer .options > :global(.field > .label) {
        grid-row: 1;
        align-self: end;
      }

      .resizer .options :global(.select),
      .quality,
      .run > :global(.btn) {
        grid-row: 2;
        margin-block-start: var(--space-1);
      }

      .resizer .options :global(.error),
      .options .hint {
        grid-row: 3;
        grid-column: 1;
        align-self: start;
        margin-block-start: var(--space-2);
      }

      .run .hint {
        inline-size: 0;
        min-inline-size: 100%;
      }
    }

    @container not (min-inline-size: 36rem) {
      .options > .run {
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

    .run {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }

    /* "Resized": done, not unavailable, so not dimmed; quiet next to the primary action. */
    .run :global(.btn.done:disabled) {
      color: var(--muted);
      background-color: transparent;
      border-color: var(--border-input);
      opacity: 1;
    }

    .muted,
    .note {
      color: var(--muted);
    }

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

    /* The quality slider: HEIC to JPG's three approved rules. */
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
