<!--
  The barcode generator's island: the type, the data, the text line and the bar size
  (barcode-tool.ts); the barcode drawn as it is typed, the check-digit line, the SVG and PNG
  downloads, Copy link and Reset. As on the QR pages, the data reaches the address only when the
  user copies the link. The PNG writer loads on the first PNG download.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
  import { BARCODE_TYPES, type BarcodeType } from "../../lib/barcode";
  import { barsPath } from "../../lib/barcode/render";
  import { saveBlob } from "../../lib/files/download";
  import { createFragmentSync } from "../../lib/url-state";
  import {
    type BarcodeDraft,
    codec,
    dataForType,
    dataLabels,
    defaultDraft,
    evaluate,
    fileName,
    HEIGHT,
    readFragment,
    svgFile,
    WIDTH,
  } from "./barcode-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<BarcodeDraft>(defaultDraft());
  let linkIssues = $state(false);
  let copyStatus = $state("");
  /** The draft the address describes after Copy link, or null when it holds no data. */
  let linkedTo: string | null = null;
  let announcement = $state("");

  const outcome = $derived(evaluate(draft, locale));
  const errors = $derived(outcome.ok ? new Map<string, string>() : outcome.errors);
  const labels = $derived(dataLabels(draft.type));
  const typeOptions = BARCODE_TYPES.map((type) => ({
    value: type,
    label: t(`bc.type.${type}` as UiKey, {}, locale),
  }));

  function restore(hash: string): void {
    const { draft: state, invalid } = readFragment(hash);
    draft = state;
    linkIssues = invalid;
    linkedTo = JSON.stringify(state);
  }

  function changed(): void {
    copyStatus = "";
  }

  function setType(next: string): void {
    const type = next as BarcodeType;
    draft = { ...draft, type, data: dataForType(draft, type) };
  }

  let announceTimer: ReturnType<typeof setTimeout> | undefined;
  /** Empties the live region, then fills it in a later task, so a repeat is announced too. */
  function announce(text: string): void {
    announcement = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => (announcement = text), 100);
  }

  function reset(): void {
    draft = defaultDraft();
    linkIssues = false;
    copyStatus = "";
    announcement = "";
    linkedTo = null;
    sync.update(codec.defaults);
    sync.flush();
  }

  async function copyLink(): Promise<void> {
    // The one place the data is written to the address. Invalid inputs make no link.
    if (!outcome.ok) {
      copyStatus = t("bc.link.invalid", {}, locale);
      return;
    }
    sync.update({
      type: draft.type,
      data: draft.data,
      text: draft.text,
      width: draft.width ?? WIDTH.default,
      height: draft.height ?? HEIGHT.default,
    });
    linkedTo = JSON.stringify(draft);
    sync.flush();
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyStatus = t("ln.linkCopied", {}, locale);
    } catch {
      copyStatus = t("ln.copyFailed", {}, locale);
    }
  }

  async function download(kind: "svg" | "png"): Promise<void> {
    if (!outcome.ok) return;
    const file = fileName(draft.type, kind);
    const blob =
      kind === "svg"
        ? new Blob([svgFile(outcome)], { type: "image/svg+xml" })
        : (await import("./png")).barcodePng(outcome.layout);
    saveBlob(blob, file);
    announce(t("qr.download.started", { file }, locale));
  }

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      clearTimeout(announceTimer);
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
</script>

<div class="generator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <Field
      type="select"
      label={t("bc.type", {}, locale)}
      hint={t("bc.type.hint", {}, locale)}
      options={typeOptions}
      bind:value={() => draft.type, setType}
    />
    <Field
      type="text"
      label={t(labels.label, {}, locale)}
      hint={t(labels.hint, {}, locale)}
      error={errors.get("data")}
      required
      autocomplete="off"
      spellcheck={false}
      inputmode={draft.type === "code128" ? "text" : "numeric"}
      bind:value={draft.data}
    />
    <div class="size field-row">
      <Field
        type="number"
        label={t("bc.width", {}, locale)}
        hint={t("bc.width.hint", {}, locale)}
        error={errors.get("width")}
        required
        inputmode="numeric"
        min={WIDTH.min}
        max={WIDTH.max}
        step="1"
        bind:value={draft.width}
      />
      <Field
        type="number"
        label={t("bc.height", {}, locale)}
        error={errors.get("height")}
        required
        inputmode="numeric"
        min={HEIGHT.min}
        max={HEIGHT.max}
        step="1"
        bind:value={draft.height}
      />
    </div>
    <Field type="checkbox" label={t("bc.text", {}, locale)} bind:checked={draft.text} />
  </div>

  <section class="result" aria-labelledby={`${uid}-result`}>
    <h2 id={`${uid}-result`}>{t("bc.result", {}, locale)}</h2>
    {#if outcome.ok}
      <div class="preview" role="img" aria-label={outcome.title}>
        <!-- The same layout as the SVG and PNG downloads, drawn as elements. A barcode is black
             on white in either theme: scanners need the contrast. -->
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${outcome.layout.width} ${outcome.layout.height}`}
          width={outcome.layout.width}
          height={outcome.layout.height}
          shape-rendering="crispEdges"
          aria-hidden="true"
        >
          <rect width="100%" height="100%" fill={outcome.layout.paper} />
          <path fill={outcome.layout.ink} d={barsPath(outcome.layout)} />
          <g fill={outcome.layout.ink} font-family={outcome.layout.font} text-anchor="middle">
            {#each outcome.layout.labels as label, i (i)}
              <text x={label.x} y={label.y} font-size={label.size}>{label.text}</text>
            {/each}
          </g>
        </svg>
      </div>
      {#if outcome.note}
        <p class="note" data-check>{outcome.note}</p>
      {/if}
      <div class="buttons">
        <Button variant="primary" onclick={() => download("png")}
          >{t("qr.download.png", {}, locale)}</Button
        >
        <Button variant="secondary" onclick={() => download("svg")}
          >{t("qr.download.svg", {}, locale)}</Button
        >
      </div>
    {:else}
      <p class="invalid">{t("ln.invalid", {}, locale)}</p>
    {/if}
  </section>
  <p class="announcer" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="secondary" icon={Copy} onclick={copyLink}
      >{t("ln.copyLink", {}, locale)}</Button
    >
    <Button variant="ghost" icon={RotateCcw} onclick={reset}>{t("ln.reset", {}, locale)}</Button>
    <p class="copy-status" role="status">{copyStatus}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .generator {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .inputs {
      display: grid;
      gap: var(--space-4);
    }

    .size {
      display: grid;
      gap: var(--space-4);
    }

    @container (min-inline-size: 36rem) {
      .size {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
        align-items: start;
      }
    }

    .link-issues {
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
      font-size: var(--font-size-sm);
    }

    .result {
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

    .preview {
      display: grid;
      justify-items: center;
      overflow: hidden;
      border: 1px solid var(--hairline);
      border-radius: var(--r-control);
    }

    .preview svg {
      display: block;
      max-inline-size: 100%;
      block-size: auto;
    }

    .note {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .buttons,
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .invalid {
      color: var(--muted);
    }

    .copy-status {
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
