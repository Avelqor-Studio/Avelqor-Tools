<!--
  Image converter island. One island for every converter page: the preset says what the page takes and writes.
  Added files are sorted by their first bytes at once: the page's formats are ready, anything else
  gets a specific message, linked to the page that converts it. The format choice shows
  only where a page writes more than one format; WebP is offered only where the canvas writes it,
  and a WebP-only page says plainly when this browser can't. AVIF support is tested
  once, on mount. "Convert" runs the files it names, one at a time, in the converter's
  Worker (started on the first file) with the options of that moment; a converted file keeps its
  download after the options change, and one line under Convert says so. One button is primary at
  a time. Progress and outcomes go to one polite live region. Files never leave the page.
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
  import type { OutputFormat } from "../../lib/image/formats";
  import { DEFAULT_ICO_SIZES, ICO_SIZES } from "../../lib/image/ico";
  import { SVG_MAX_SIDE, SVG_SCALES } from "../../lib/image/limits";
  import type { SvgChoice } from "../../lib/image/svg-size";
  import type { Processed } from "../../lib/image/pipeline";
  import { cancelled, type Outcome } from "../../lib/worker/protocol";
  import { createZip } from "../../lib/zip";
  import { type ConverterClient, createConverterClient } from "./client";
  import ConverterRow from "./ConverterRow.svelte";
  import { DEFAULT_QUALITY, outputOf, QUALITY_MAX, QUALITY_MIN } from "./pipeline";
  import { PICKER_ACCEPT, PRESETS, type PresetId } from "./presets";
  import {
    addRows,
    CONCURRENCY,
    DEFAULT_SVG,
    type FailCode,
    formatList,
    formatName,
    initialPhase,
    isStale,
    MAX_FILE_BYTES,
    MAX_FILES,
    type Output,
    outputs,
    progressMessage,
    refusedMessage,
    type Row,
    type RunKey,
    runLabel,
    runnable,
    settledPhase,
    skippedMessage,
    updateRow,
    zipFiles,
    zipName,
    zipOffer,
  } from "./state";

  interface Props {
    preset: PresetId;
    locale?: Locale;
    /** Live converter pages by id, for wrong-input links. */
    links?: Readonly<Partial<Record<PresetId, string>>>;
  }

  let { preset: presetId, locale = i18nConfig.defaultLocale, links = {} }: Props = $props();

  // svelte-ignore state_referenced_locally
  const preset = PRESETS[presetId];
  const uid = $props.id();
  const pickId = `${uid}-pick`;
  const addFirstId = `${uid}-add-first`;
  const staleId = `${uid}-stale`;
  const qualityHintId = `${uid}-quality-hint`;
  const svgHintId = `${uid}-svg-hint`;
  const icoHintId = `${uid}-ico-hint`;
  const icoErrorId = `${uid}-ico-error`;
  const removeId = (id: number) => `${uid}-remove-${id}`;
  /** The pica-free Worker for plain conversions; the ICO Worker only once ICO is written. */
  const plain = createConverterClient();
  let ico: ConverterClient | null = null;
  const clientFor = (format: OutputFormat | "same") =>
    format === "ico" ? (ico ??= createConverterClient("ico")) : plain;
  const types = $derived(formatList(preset.accept, locale));

  let rows = $state.raw<Row[]>([]);
  let nextId = 1;
  let format = $state<string>(preset.outputs[0] ?? "png");
  let quality = $state(Math.round(DEFAULT_QUALITY * 100));
  let svgMode = $state<string>(DEFAULT_SVG.mode);
  let svgScale = $state("1");
  let svgWidth = $state<number | null>(1024);
  let icoChosen = $state<number[]>([...DEFAULT_ICO_SIZES]);
  /** WebP output: detected after hydration; null until then. */
  let webp = $state<boolean | null>(null);
  /** AVIF input: tested after hydration; null until then or where the page takes none. */
  let avif = $state<boolean | null>(null);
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
  // The probe loads only on pages that take AVIF, on first use.
  const avifProbe = () => import("../../lib/image/avif-probe").then((m) => m.decodesAvif());

  onMount(() => {
    webp = canvasEncodes("webp");
    if (preset.accept.includes("avif")) void avifProbe().then((ok) => (avif = ok));
  });

  const offered = $derived(preset.outputs.filter((choice) => choice !== "webp" || webp === true));
  const icoSizes = $derived(ICO_SIZES.filter((size) => icoChosen.includes(size)));
  /** A page whose only output this browser can't write (WebP in Safari). */
  const unwritable = $derived(webp === false && offered.length === 0);
  const output = $derived(outputOf(format as OutputFormat, quality / 100));
  const icoInvalid = $derived(output.format === "ico" && icoSizes.length === 0);
  /** SVG size options: on the SVG page, and on the hub once an SVG is in the list. */
  const showSvg = $derived(
    preset.accept.includes("svg") &&
      (preset.id === "svg-to-png" || rows.some((row) => row.svg !== undefined)),
  );
  const widthOk = $derived(
    svgWidth !== null && Number.isInteger(svgWidth) && svgWidth >= 1 && svgWidth <= SVG_MAX_SIDE,
  );
  const svgChoice = $derived<SvgChoice | null>(
    svgMode === "width"
      ? widthOk && svgWidth !== null
        ? { mode: "width", width: svgWidth }
        : null
      : { mode: "scale", scale: Number(svgScale) },
  );
  const svgInvalid = $derived(showSvg && svgChoice === null);
  const key = $derived<RunKey>({ output, svg: svgChoice ?? DEFAULT_SVG, icoSizes });
  const toRun = $derived(unwritable || svgInvalid || icoInvalid ? [] : runnable(rows, key));
  const offer = $derived(zipOffer(rows));
  const all = $derived(outputs(rows));
  const anyStale = $derived(rows.some((row) => isStale(row, key)));
  const outputCount = $derived(all.length);
  const done = $derived(running === null && toRun.length === 0 && outputCount > 0);
  const runLeads = $derived(running !== null || toRun.length > 0 || rows.length === 0);
  const buttonLabel = $derived(
    running ?? (done ? t("convert.done", {}, locale) : runLabel(toRun, locale)),
  );
  const lossy = $derived(output.format === "jpeg" || output.format === "webp");
  const showQuality = $derived(
    preset.outputs.some((choice) => choice === "jpeg" || choice === "webp"),
  );
  const qualityText = $derived(t("image.quality.value", { percent: quality }, locale));
  const describedBy = $derived(rows.length === 0 ? addFirstId : anyStale ? staleId : undefined);

  $effect(() => {
    // WebP detected missing after hydration: fall back to the first format this browser writes.
    if (!offered.includes(format as OutputFormat) && offered[0]) format = offered[0];
  });

  async function announce(message: string): Promise<void> {
    // Cleared first so a repeated message is announced again.
    announcement = "";
    await tick();
    announcement = message;
  }

  /** Sorts files by content as they come, in the order they were added. */
  function addFiles(files: File[]): void {
    adding = adding.then(async () => {
      const added = await Promise.all(files.map((file) => initialPhase(file, preset, avifProbe)));
      const result = addRows(
        rows,
        files.map((file, i) => ({ file, ...(added[i] ?? { phase: { kind: "ready" as const } }) })),
        nextId,
      );
      nextId += files.length;
      rows = result.rows;
      skipped = skippedMessage(result.skipped, locale);
      const refused = result.added.filter((row) => row.phase.kind === "failed").length;
      if (refused > 0) await announce(refusedMessage(refused, locale));
    });
  }

  async function convert(): Promise<void> {
    if (running || toRun.length === 0) return;
    const runKey = key;
    const items = toRun;
    const ids = items.map((row) => row.id);
    const queued = new Set(ids);
    // A converted file that is converted again keeps its old result if this run is cancelled.
    const before = new Map(items.map((row) => [row.id, row.phase]));
    rows = rows.map((row) =>
      queued.has(row.id) ? { ...row, phase: { kind: "queued" as const } } : row,
    );
    running = runLabel(items, locale);
    controller = new AbortController();
    await runBatch(
      items,
      async (row, context): Promise<Outcome<Processed[], FailCode>> => {
        // A file removed while waiting is skipped, not converted.
        if (!rows.some((candidate) => candidate.id === row.id)) return cancelled();
        // An SVG is drawn here at the output size; the Worker can't decode it.
        let bitmap: ImageBitmap | undefined;
        if (row.svg !== undefined) {
          const { svgOutputSize } = await import("../../lib/image/svg-size");
          const size = svgOutputSize(row.svg, runKey.svg);
          if (!size.ok) return { ok: false as const, code: size.code, detail: "" };
          const { rasterizeSvg } = await import("../../lib/image/svg");
          const drawn = await rasterizeSvg(row.file, size.value);
          if (!drawn.ok) return { ok: false as const, code: drawn.code, detail: "" };
          bitmap = drawn.value;
        }
        try {
          // Page 0 reports the page count of a multi-page TIFF; the other pages follow as their
          // own jobs, so one page is in memory at a time.
          const job = {
            file: row.file,
            accept: preset.accept,
            params: runKey.output.format === "ico" ? { icoSizes: runKey.icoSizes } : {},
            output: runKey.output,
            ...(bitmap ? { bitmap } : {}),
          };
          const client = clientFor(runKey.output.format);
          const firstPage = await client.process(job, context.signal);
          if (!firstPage.ok) return firstPage;
          const results = [firstPage.value];
          for (let page = 1; page < (firstPage.value.pages ?? 1); page++) {
            const next = await client.process({ ...job, page }, context.signal);
            if (!next.ok) return next;
            results.push(next.value);
          }
          return { ok: true as const, value: results };
        } finally {
          bitmap?.close();
        }
      },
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
              results: item.value,
              key: runKey,
            });
          } else if (item.status === "failed" || item.status === "cancelled") {
            const settled = settledPhase(item, runKey);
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

  function download(item: Output): void {
    saveBlob(item.result.blob, item.name);
  }

  async function downloadZip(): Promise<void> {
    if (zipping || offer !== "ready") return;
    zipping = true;
    const files = zipFiles(rows);
    const name = zipName(preset.id);
    zipStatus = t("image.zip.preparing", { done: 0, total: files.length }, locale);
    const outcome = await createZip(files, {
      onProgress: (count, total) => {
        zipStatus = t("image.zip.preparing", { done: count, total }, locale);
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

<div class="converter" data-preset={preset.id}>
  {#if avif === false}
    <p class="unsupported" data-avif-unsupported>{t("convert.avifUnsupported", {}, locale)}</p>
  {/if}
  {#if unwritable}
    <p class="unsupported" data-webp-unsupported>{t("convert.webpUnsupported", {}, locale)}</p>
  {/if}
  <Dropzone
    icon={FileImage}
    id={pickId}
    label={t("convert.dropzone.label", {}, locale)}
    hint={t("convert.dropzone.hint", { types }, locale)}
    accept={PICKER_ACCEPT}
    typeLabel={types}
    maxFiles={MAX_FILES}
    maxBytes={MAX_FILE_BYTES}
    onfiles={addFiles}
    {locale}
  />
  <p class="skipped" role="status">{skipped}</p>

  {#if showSvg}
    <div class="svg" data-svg-options>
      <Field
        type="radio"
        segmented
        label={t("convert.svg.label", {}, locale)}
        hint={t("convert.svg.hint", {}, locale)}
        options={[
          { value: "scale", label: t("convert.svg.scale", {}, locale) },
          { value: "width", label: t("convert.svg.width", {}, locale) },
        ]}
        bind:value={svgMode}
      />
      <div class="svg-size" id={svgHintId}>
        {#if svgMode === "scale"}
          <Field
            type="select"
            label={t("convert.svg.scale", {}, locale)}
            options={SVG_SCALES.map((scale) => ({
              value: String(scale),
              label:
                scale === 1
                  ? t("convert.svg.scaleOwn", {}, locale)
                  : t("convert.svg.scaleValue", { scale }, locale),
            }))}
            bind:value={svgScale}
          />
        {:else}
          <Field
            type="number"
            label={t("convert.svg.widthField", {}, locale)}
            error={widthOk || svgWidth === null
              ? undefined
              : t(
                  "image.error.side",
                  { max: new Intl.NumberFormat(locale).format(SVG_MAX_SIDE) },
                  locale,
                )}
            inputmode="numeric"
            min={1}
            max={SVG_MAX_SIDE}
            step="1"
            bind:value={svgWidth}
          />
        {/if}
      </div>
    </div>
  {/if}

  <div
    class={["options", showQuality && "with-quality", preset.outputs.length > 1 && "with-format"]}
  >
    {#if preset.outputs.length > 1}
      <Field
        type="select"
        label={t("image.format.label", {}, locale)}
        options={offered.map((choice) => ({ value: choice, label: formatName(choice, locale) }))}
        bind:value={format}
      />
    {/if}
    {#if showQuality}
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
              disabled={!lossy}
              aria-valuetext={qualityText}
              bind:value={quality}
            />
            <!-- aria-live off: the slider's aria-valuetext already speaks each value once. -->
            <output for={attrs.id} class={["value", !lossy && "muted"]} aria-live="off"
              >{lossy ? qualityText : t("image.quality.lossless", {}, locale)}</output
            >
          </div>
          <p class="muted hint" id={qualityHintId}>{t("image.quality.hint", {}, locale)}</p>
        {/snippet}
      </Field>
    {/if}
    {#if output.format === "ico"}
      <!-- The hint and the error describe the group; the error region is always present, so
           screen readers announce "Choose at least one size." when the last box is cleared. -->
      <fieldset class="ico" data-ico-sizes aria-describedby={`${icoHintId} ${icoErrorId}`}>
        <legend>{t("convert.ico.label", {}, locale)}</legend>
        <div class="ico-sizes">
          {#each ICO_SIZES as size (size)}
            <label class="ico-size">
              <input type="checkbox" value={size} bind:group={icoChosen} />
              {t("convert.ico.size", { size }, locale)}
            </label>
          {/each}
        </div>
        <!-- One grid cell, so the empty error region adds no gap until it has text. -->
        <div>
          <p class="hint muted" id={icoHintId}>{t("convert.ico.hint", {}, locale)}</p>
          <p class="hint invalid" id={icoErrorId} role="status" data-ico-error>
            {icoInvalid ? t("convert.ico.none", {}, locale) : ""}
          </p>
        </div>
      </fieldset>
    {/if}
    <div class="run" bind:this={runBox}>
      <Button
        variant={done ? "secondary" : "primary"}
        class={done ? "done" : ""}
        loading={running !== null}
        disabled={running === null && toRun.length === 0}
        aria-describedby={describedBy}
        onclick={() => void convert()}>{buttonLabel}</Button
      >
      {#if rows.length === 0}
        <p class="muted hint" id={addFirstId}>{t("convert.addFirst", {}, locale)}</p>
      {:else if anyStale}
        <p class="muted hint" id={staleId}>{t("convert.stale", {}, locale)}</p>
      {/if}
    </div>
  </div>
  <!-- No metadata, and transparency → white for JPG: said before any conversion. -->
  <p class="note">
    {t(output.format === "jpeg" ? "convert.notice.jpeg" : "convert.notice", {}, locale)}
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
          <ConverterRow
            {row}
            {locale}
            {preset}
            {links}
            outputs={all.filter((item) => item.id === row.id)}
            primary={!runLeads && offer !== "ready" && outputCount === 1}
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
    .files,
    .svg {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
    }

    .svg {
      gap: var(--space-2);
    }

    .svg-size {
      display: grid;
      grid-template-columns: minmax(0, 14rem);
      margin-block-start: var(--space-2);
    }

    /* Format, quality and Convert in one row when there is room, as in the resizer. */
    @container (min-inline-size: 36rem) {
      .options.with-quality {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-rows:
          auto auto
          minmax(calc(var(--space-2) + 2 * var(--font-size-sm) * var(--line-height-body)), auto);
        gap: 0 var(--space-4);
      }

      .options.with-quality.with-format {
        grid-template-columns: minmax(0, 12rem) minmax(0, 1fr) auto;
      }

      .converter .options.with-quality > :global(.field),
      .options.with-quality > .run {
        display: grid;
        grid-row: 1 / span 3;
        grid-template-rows: subgrid;
        gap: 0;
        align-items: center;
      }

      .converter .options.with-quality > :global(.field > .label) {
        grid-row: 1;
        align-self: end;
      }

      .converter .options.with-quality :global(.select),
      .with-quality .quality,
      .with-quality .run > :global(.btn) {
        grid-row: 2;
        margin-block-start: var(--space-1);
      }

      .converter .options.with-quality :global(.error),
      .with-quality .hint {
        grid-row: 3;
        grid-column: 1;
        align-self: start;
        margin-block-start: var(--space-2);
      }

      .with-quality .run .hint {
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

    /* "Converted": done, not unavailable, so not dimmed; quiet next to the primary action. */
    .run :global(.btn.done:disabled) {
      color: var(--muted);
      background-color: transparent;
      border-color: var(--border-input);
      opacity: 1;
    }

    .ico {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .ico legend {
      padding: 0;
      margin-block-end: var(--space-2);
      font-weight: var(--font-weight-medium);
    }

    /* Fixed columns, so the boxes wrap the same in the fallback face and the web font (CLS). */
    .ico-sizes {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
      gap: var(--space-2) var(--space-4);
    }

    .ico-size {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-block-size: 2.75rem;
      font-variant-numeric: tabular-nums;
    }

    .ico-size input {
      inline-size: 1.25rem;
      block-size: 1.25rem;
      margin: 0;
      accent-color: var(--ink);
    }

    .invalid {
      color: var(--danger);
    }

    .unsupported {
      margin: 0;
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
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
