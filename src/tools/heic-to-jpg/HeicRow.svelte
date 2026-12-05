<!--
  One file of HEIC to JPG: its status, the converted result with
  its notes and download, or a specific error. A JPG, PNG or WebP gets the wrong-format message,
  linked to the image resizer once that page is live. The file size shows beside the name until
  the file is converted; the result line then shows before → after. Notes are tied to the row
  with aria-describedby. Styles follow the EXIF remover's FileRow.
-->
<script lang="ts">
  import { CircleAlert, CircleCheck, Download } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import { formatBytes } from "../../components/core/dropzone";
  import Icon from "../../components/core/Icon.svelte";
  import { type Locale, t, tParts } from "../../i18n";
  import {
    errorMessage,
    formatLabel,
    noteMessage,
    resizerFormat,
    resultDetails,
    type Row,
  } from "./state";

  interface Props {
    row: Row;
    locale: Locale;
    /** The image resizer's page; null while it is not live (the message has no link). */
    resizerHref: string | null;
    /** The download name, for converted rows. */
    downloadName: string | null;
    /** The Download is the page's primary action (the only converted file, nothing to convert). */
    primary: boolean;
    /** Id of the Remove button, so the island can move focus to it. */
    removeId: string;
    onremove: (id: number) => void;
    ondownload: (id: number) => void;
  }

  let { row, locale, resizerHref, downloadName, primary, removeId, onremove, ondownload }: Props =
    $props();

  const uid = $props.id();
  const nameId = `${uid}-name`;
  const phase = $derived(row.phase);
  const name = $derived(row.file.name);
  const linkedFormat = $derived(resizerHref ? resizerFormat(row.phase, locale) : null);
  const notes = $derived(phase.kind === "converted" ? phase.result.notes : []);
  const noteId = (i: number) => `${uid}-note-${i}`;
  const describedBy = $derived(notes.map((_, i) => noteId(i)).join(" ") || undefined);
</script>

<li class="row" aria-labelledby={nameId} aria-describedby={describedBy}>
  <div class="head">
    <h3 class="name" id={nameId}><bdi>{name}</bdi></h3>
    {#if phase.kind !== "converted"}
      <span class="size">{formatBytes(row.file.size, locale)}</span>
    {/if}
    <!-- Accessible name "Remove <name>" starts with the visible label (WCAG 2.5.3). -->
    <Button id={removeId} variant="ghost" size="sm" onclick={() => onremove(row.id)}
      >{t("heic.remove", {}, locale)}<span class="visually-hidden">{" "}<bdi>{name}</bdi></span
      ></Button
    >
  </div>

  {#if phase.kind === "ready"}
    <p class="status">{t("heic.status.ready", {}, locale)}</p>
  {:else if phase.kind === "queued"}
    <p class="status">{t("heic.status.queued", {}, locale)}</p>
  {:else if phase.kind === "converting"}
    <p class="status">{t("heic.status.converting", {}, locale)}</p>
  {:else if phase.kind === "converted"}
    {@const details = resultDetails(row.file.size, phase.result, locale)}
    <div class="result">
      <p class="converted">
        <Icon icon={CircleCheck} size={20} />
        <span
          >{t(
            "heic.converted",
            { format: formatLabel(phase.options.format, locale) },
            locale,
          )}</span
        >
      </p>
      <p class="note">
        <span aria-hidden="true">{details.text}</span><span class="visually-hidden"
          >{details.spoken}</span
        >
      </p>
      {#each notes as note, i (i)}
        <p class="note" id={noteId(i)}>{noteMessage(note, locale)}</p>
      {/each}
      <Button
        variant={primary ? "primary" : "secondary"}
        icon={Download}
        onclick={() => ondownload(row.id)}
        >{t("heic.download", {}, locale)}<span class="visually-hidden"
          >{" "}<bdi>{downloadName ?? name}</bdi></span
        ></Button
      >
    </div>
  {:else if phase.kind === "failed"}
    <p class="error">
      <Icon icon={CircleAlert} size={20} />
      <span>
        {#if linkedFormat && resizerHref}
          {#each tParts("heic.error.not-heic.linked", locale) as part, i (i)}
            {#if "text" in part}{part.text}{:else if part.param === "format"}{linkedFormat}{:else}<a
                href={resizerHref}>{t("heic.error.not-heic.link", {}, locale)}</a
              >{/if}
          {/each}
        {:else}
          {errorMessage(phase, locale)}
        {/if}
      </span>
    </p>
  {:else if phase.kind === "cancelled"}
    <p class="status">{t("heic.status.cancelled", {}, locale)}</p>
  {/if}
</li>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .row {
      display: grid;
      gap: var(--space-3);
      min-inline-size: 0;
      padding: var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2) var(--space-3);
      min-inline-size: 0;
    }

    .name {
      flex: 1 1 12rem;
      min-inline-size: 0;
      margin: 0;
      overflow-wrap: anywhere;
      font-size: var(--font-size-md);
    }

    .size,
    .note,
    .status {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .result {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
    }

    p {
      margin: 0;
    }

    .converted,
    .error {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
    }

    .converted {
      font-weight: var(--font-weight-medium);
      color: var(--success);
    }

    .error {
      color: var(--danger);
    }

    .error a {
      color: inherit;
    }

    .visually-hidden {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .result :global(.btn) {
      justify-self: start;
    }

    .converted :global(svg),
    .error :global(svg) {
      flex: none;
    }
  }
</style>
