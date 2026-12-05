<!--
  Batch and ZIP demo for /dev/batch-zip/: files go through the demo Worker via the batch
  runner (one at a time), each row shows its status, the polite live region announces progress,
  and "Download ZIP" zips the finished files in the ZIP Worker. Used by
  tests/e2e/dev-batch-zip.spec.ts. Dev only, never built.
-->
<script lang="ts">
  import Button from "../../components/core/Button.svelte";
  import Dropzone from "../../components/core/Dropzone.svelte";
  import { Upload } from "lucide";
  import { onMount } from "svelte";
  import { type BatchProgress, runBatch } from "../../lib/batch";
  import { saveBlob } from "../../lib/files/download";
  import { outputNames } from "../../lib/files/names";
  import { createWorkerClient } from "../../lib/worker/client";
  import { createZip, ZIP_MAX_BYTES, type ZipFile } from "../../lib/zip";
  import type { DemoOps } from "./_batch-zip-worker";

  // Flake record, read by dev-batch-zip.spec.ts on failure: when this page load started
  // (a reload gives a new timeOrigin), each input/change event on the file input (capture phase
  // sees the files before Dropzone's handler; bubble phase sees 0 once handleChange has reset the
  // input), Dropzone's status text, and each call of onfiles and process. Times in ms since load.
  interface TraceEntry {
    event: string;
    t: number;
    detail?: Record<string, unknown>;
  }
  const trace: TraceEntry[] = [];
  const record = (event: string, detail?: Record<string, unknown>) => {
    const t = Math.round(performance.now());
    trace.push(detail ? { event, t, detail } : { event, t });
  };
  if (typeof document !== "undefined") {
    const [navigation] = performance.getEntriesByType("navigation");
    Object.assign(window, {
      __batchZipTrace: {
        timeOrigin: performance.timeOrigin,
        navigation: navigation instanceof PerformanceNavigationTiming ? navigation.type : "",
        entries: trace,
      },
    });
    record("init", { ssr: document.querySelectorAll("astro-island[ssr]").length });
    for (const type of ["input", "change"]) {
      for (const capture of [true, false]) {
        document.addEventListener(
          type,
          (event) => {
            const target = event.target;
            if (!(target instanceof HTMLInputElement) || target.type !== "file") return;
            record(`${type}:${capture ? "capture" : "bubble"}`, {
              files: target.files?.length ?? -1,
              trusted: event.isTrusted,
              disabled: target.disabled,
              connected: target.isConnected,
              ssr: document.querySelectorAll("astro-island[ssr]").length,
            });
          },
          { capture },
        );
      }
    }
  }
  onMount(() => {
    record("mounted");
    const status = document.querySelector('.dropzone [aria-live="polite"]');
    if (!status) return;
    const observer = new MutationObserver(() =>
      record("dropzone-status", { text: status.textContent?.trim() ?? "" }),
    );
    observer.observe(status, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  });

  const client = createWorkerClient<DemoOps>(
    () => new Worker(new URL("./_batch-zip-worker.ts", import.meta.url), { type: "module" }),
  );

  interface Row {
    name: string;
    status: string;
    detail: string;
  }

  let rows = $state<Row[]>([]);
  let finished = $state.raw<ZipFile[]>([]);
  let slow = $state(false);
  let running = $state(false);
  let announcement = $state("");
  let zipStatus = $state("");
  let controller: AbortController | null = null;

  function summary(progress: BatchProgress): string {
    const { succeeded, failed, cancelled, total } = progress;
    if (progress.final)
      return `Finished: ${succeeded} processed, ${failed} failed, ${cancelled} cancelled.`;
    return `${succeeded + failed + cancelled} of ${total} files finished, ${failed} failed.`;
  }

  async function process(files: File[]): Promise<void> {
    record("process", { files: files.length });
    const names = outputNames(
      files.map((file) => file.name),
      { fallback: "image" },
    );
    rows = names.map((name) => ({ name, status: "queued", detail: "" }));
    finished = [];
    zipStatus = "";
    controller = new AbortController();
    running = true;
    announcement = `Processing ${files.length} files.`;
    const delayMs = slow ? 1500 : 0;
    const items = await runBatch(
      files,
      (file, { signal }) => client.run("copy", { file, delayMs }, { signal }),
      {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === "progress") {
            if (event.announce) announcement = summary(event);
            return;
          }
          const row = rows[event.item.index];
          if (!row) return;
          row.status = event.item.status;
          row.detail =
            event.item.status === "failed" ? `${event.item.code}: ${event.item.detail}` : "";
        },
      },
    );
    finished = items.flatMap((item) =>
      item.status === "done" ? [{ name: names[item.index] ?? "image", data: item.value }] : [],
    );
    running = false;
    controller = null;
  }

  async function downloadZip(): Promise<void> {
    zipStatus = "Preparing ZIP.";
    const outcome = await createZip(finished, {
      onProgress: (done, total) => (zipStatus = `Preparing ZIP: ${done} of ${total}.`),
    });
    if (!outcome.ok) {
      zipStatus = `ZIP failed: ${outcome.code}.`;
      return;
    }
    saveBlob(outcome.value, "batch-demo.zip");
    zipStatus = "ZIP downloaded.";
  }
</script>

<div class="demo">
  <Dropzone
    icon={Upload}
    label="Choose files"
    hint={`Any files, up to 10. JPEG, PNG and WebP pass, others fail. ZIP limit ${ZIP_MAX_BYTES / 1024 / 1024} MiB.`}
    maxFiles={10}
    disabled={running}
    onfiles={(files) => {
      record("onfiles", { files: files.length });
      void process(files);
    }}
  />
  <label class="slow">
    <input type="checkbox" bind:checked={slow} disabled={running} />
    Slow mode (1.5 s per file, to try Cancel)
  </label>
  <div class="actions">
    <Button variant="secondary" disabled={!running} onclick={() => controller?.abort()}>
      Cancel
    </Button>
    <Button disabled={running || finished.length === 0} onclick={() => void downloadZip()}>
      Download ZIP
    </Button>
  </div>
  <p role="status" data-testid="announcement">{announcement}</p>
  <p role="status" data-testid="zip-status">{zipStatus}</p>
  {#if rows.length > 0}
    <ul data-testid="rows">
      {#each rows as row, index (index)}
        <li data-status={row.status}>
          <span class="name">{row.name}</span>: {row.status}{row.detail ? ` (${row.detail})` : ""}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .demo {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
    }

    .slow {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }

    .name {
      overflow-wrap: anywhere;
    }
  }
</style>
