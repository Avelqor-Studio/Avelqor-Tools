<!--
  EXIF remover island. Added
  files are checked at once in the tool's Worker (worker.ts) and show what was found; "Remove
  metadata" cleans them there, the output is parsed again, and only a verified file can be
  downloaded, under its original name, alone or in one ZIP. Work is queued, so files added during
  a batch are checked after it; Cancel stops everything queued. Progress and outcomes go to one
  polite live region, at most every 5 s while running (runBatch's `announce`). Nothing is sent
  anywhere: files, coordinates and results stay in this page.
-->
<script lang="ts">
  import { exifRemove } from "../../icons";
  import { tick } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Dropzone from "../../components/core/Dropzone.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import { runBatch } from "../../lib/batch";
  import { saveBlob } from "../../lib/files/download";
  import { outputNames } from "../../lib/files/names";
  import { createZip } from "../../lib/zip";
  import { createExifClient } from "./client";
  import FileRow from "./FileRow.svelte";
  import {
    ACCEPT,
    addRows,
    CONCURRENCY,
    cleanable,
    MAX_FILE_BYTES,
    MAX_FILES,
    progressMessage,
    type Row,
    settledPhase,
    updateRow,
    verifiedFiles,
    ZIP_NAME,
    zipErrorMessage,
    zipOffer,
  } from "./state";

  interface Props {
    locale?: Locale;
    /** HEIC to JPG's page; null while that tool is not live (the HEIC message has no link). */
    heicHref?: string | null;
  }

  let { locale = i18nConfig.defaultLocale, heicHref = null }: Props = $props();

  const uid = $props.id();
  const pickId = `${uid}-pick`;
  const removeId = (id: number) => `${uid}-remove-${id}`;
  const client = createExifClient();

  let rows = $state.raw<Row[]>([]);
  let nextId = 1;
  let busy = $state<"scan" | "clean" | null>(null);
  let announcement = $state("");
  let skippedMessage = $state("");
  let zipStatus = $state("");
  let zipping = $state(false);
  let resultsHeading = $state<HTMLElement>();
  let pending: Promise<void> = Promise.resolve();
  let queued = 0;
  let controller: AbortController | null = null;

  const toClean = $derived(cleanable(rows));
  const offer = $derived(zipOffer(rows));

  /** Runs `job` after the queued ones; all share one AbortController until the queue drains. */
  function enqueue(stage: "scan" | "clean", job: (signal: AbortSignal) => Promise<void>): void {
    queued++;
    controller ??= new AbortController();
    const { signal } = controller;
    pending = pending
      .then(async () => {
        busy = stage;
        await job(signal);
      })
      .finally(() => {
        queued--;
        if (queued === 0) {
          busy = null;
          controller = null;
        }
      });
  }

  function batch(stage: "scan" | "clean", items: readonly Row[], signal: AbortSignal) {
    const ids = items.map((row) => row.id);
    return runBatch(
      items,
      (row, context) => client.run(stage, { file: row.file }, { signal: context.signal }),
      {
        concurrency: CONCURRENCY,
        signal,
        onEvent: (event) => {
          if (event.type === "progress") {
            if (event.announce) announcement = progressMessage(stage, event, locale);
            return;
          }
          const { item } = event;
          const id = ids[item.index];
          const row = rows.find((candidate) => candidate.id === id);
          if (id === undefined || !row) return;
          if (item.status === "done") {
            const value = item.value;
            if (!("blob" in value)) {
              rows = updateRow(rows, id, { phase: { kind: "found", findings: value } });
            } else if (row.phase.kind === "cleaning") {
              const { findings } = row.phase;
              rows = updateRow(rows, id, { phase: { kind: "verified", findings, cleaned: value } });
            }
          } else if (item.status === "failed" || item.status === "cancelled") {
            rows = updateRow(rows, id, { phase: settledPhase(row, stage, item) });
          }
        },
      },
    );
  }

  function addFiles(files: File[]): void {
    const result = addRows(rows, files, nextId);
    nextId += files.length;
    rows = result.rows;
    skippedMessage =
      result.skipped === 0
        ? ""
        : t(
            `exif.skipped.${result.skipped === 1 ? "one" : "other"}`,
            { count: result.skipped, max: MAX_FILES },
            locale,
          );
    if (result.added.length === 0) return;
    const added = result.added;
    enqueue("scan", async (signal) => {
      await batch("scan", added, signal);
    });
  }

  function clean(): void {
    if (busy || toClean.length === 0) return;
    const items = toClean.flatMap((row) =>
      "findings" in row.phase && row.phase.findings
        ? [{ ...row, phase: { kind: "cleaning" as const, findings: row.phase.findings } }]
        : [],
    );
    const ids = new Set(items.map((row) => row.id));
    rows = rows.map((row) => items.find((item) => item.id === row.id) ?? row);
    enqueue("clean", async (signal) => {
      await batch("clean", items, signal);
      // Move focus to the results so keyboard and screen-reader users land on the outcome.
      if (rows.some((row) => ids.has(row.id))) {
        await tick();
        resultsHeading?.focus();
      }
    });
  }

  function reveal(id: number): void {
    const row = rows.find((candidate) => candidate.id === id);
    if (row) rows = updateRow(rows, id, { reveal: !row.reveal });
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
    if (row?.phase.kind !== "verified") return;
    saveBlob(row.phase.cleaned.blob, outputNames([row.file.name])[0] ?? row.file.name);
  }

  async function downloadZip(): Promise<void> {
    if (zipping || offer !== "ready") return;
    zipping = true;
    const files = verifiedFiles(rows);
    zipStatus = t("exif.zip.preparing", { done: 0, total: files.length }, locale);
    const outcome = await createZip(files, {
      onProgress: (done, total) => {
        zipStatus = t("exif.zip.preparing", { done, total }, locale);
      },
    });
    zipping = false;
    if (!outcome.ok) {
      zipStatus = zipErrorMessage(outcome.code, locale);
      return;
    }
    saveBlob(outcome.value, ZIP_NAME);
    zipStatus = t("exif.zip.done", { name: ZIP_NAME }, locale);
  }
</script>

<div class="remover">
  <Dropzone
    id={pickId}
    icon={exifRemove}
    label={t("exif.dropzone.label", {}, locale)}
    hint={t("exif.dropzone.hint", {}, locale)}
    accept={ACCEPT}
    typeLabel={t("exif.dropzone.types", {}, locale)}
    maxFiles={MAX_FILES}
    maxBytes={MAX_FILE_BYTES}
    onfiles={addFiles}
    {locale}
  />
  <p class="skipped" role="status">{skippedMessage}</p>

  {#if rows.length > 0}
    <section class="files" aria-labelledby={`${uid}-files`}>
      <h2 id={`${uid}-files`} tabindex="-1" bind:this={resultsHeading}>
        {t("exif.files", {}, locale)}
      </h2>
      <div class="actions">
        <Button
          loading={busy !== null}
          disabled={busy === null && toClean.length === 0}
          onclick={clean}>{t("exif.clean", {}, locale)}</Button
        >
        {#if busy}
          <Button variant="secondary" onclick={() => controller?.abort()}
            >{t("exif.cancel", {}, locale)}</Button
          >
        {/if}
        {#if offer === "ready"}
          <Button variant="secondary" loading={zipping} onclick={() => void downloadZip()}
            >{t("exif.downloadZip", {}, locale)}</Button
          >
        {/if}
        <Button variant="ghost" onclick={() => void clear()}>{t("exif.clear", {}, locale)}</Button>
      </div>
      {#if offer === "too-large"}
        <p class="note">{zipErrorMessage("zip-too-large", locale)}</p>
      {/if}
      <p class="note" role="status">{zipStatus}</p>
      <ul class="list">
        {#each rows as row (row.id)}
          <FileRow
            {row}
            {locale}
            {heicHref}
            removeId={removeId(row.id)}
            onreveal={reveal}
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
    .remover {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
      min-inline-size: 0;
    }

    .files {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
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
