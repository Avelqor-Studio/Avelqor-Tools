<!--
  One file of the image resizer: its status, the result with the
  before → after size and file size, its notes and download, or a specific error, inside the shared
  FileRow. The file size shows beside the name until the file is resized. Notes are tied to the row
  with aria-describedby.
-->
<script lang="ts">
  import { CircleAlert, CircleCheck, Download } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import FileRow from "../../components/core/FileRow.svelte";
  import Icon from "../../components/core/Icon.svelte";
  import { type Locale, t } from "../../i18n";
  import { errorMessage, noteMessage, resultDetails, type Row } from "./state";

  interface Props {
    row: Row;
    locale: Locale;
    /** The download name, for resized rows. */
    downloadName: string | null;
    /** The Download is the page's primary action (the only resized file, nothing to resize). */
    primary: boolean;
    /** Id of the Remove button, so the island can move focus to it. */
    removeId: string;
    onremove: (id: number) => void;
    ondownload: (id: number) => void;
  }

  let { row, locale, downloadName, primary, removeId, onremove, ondownload }: Props = $props();

  const uid = $props.id();
  const phase = $derived(row.phase);
  const name = $derived(row.file.name);
  const notes = $derived(phase.kind === "resized" ? phase.result.notes : []);
  const noteId = (i: number) => `${uid}-note-${i}`;
  const describedBy = $derived(notes.map((_, i) => noteId(i)).join(" ") || undefined);
</script>

<FileRow
  {name}
  size={phase.kind === "resized" ? null : row.file.size}
  {locale}
  removeLabel={t("image.remove", {}, locale)}
  {removeId}
  onremove={() => onremove(row.id)}
  {describedBy}
>
  {#if phase.kind === "ready"}
    <p class="file-status">{t("resize.status.ready", {}, locale)}</p>
  {:else if phase.kind === "queued"}
    <p class="file-status">{t("resize.status.queued", {}, locale)}</p>
  {:else if phase.kind === "resizing"}
    <p class="file-status">{t("resize.status.resizing", {}, locale)}</p>
  {:else if phase.kind === "resized"}
    {@const details = resultDetails(row.file.size, phase.result, locale)}
    <div class="file-result">
      <p class="file-ok">
        <Icon icon={CircleCheck} size={20} />
        <span
          ><span aria-hidden="true">{details.heading}</span><span class="visually-hidden"
            >{details.headingSpoken}</span
          ></span
        >
      </p>
      <p class="file-note" data-result>
        <span aria-hidden="true">{details.text}</span><span class="visually-hidden"
          >{details.spoken}</span
        >
      </p>
      {#each notes as note, i (note)}
        <p class="file-note" id={noteId(i)}>{noteMessage(note, phase.result.format, locale)}</p>
      {/each}
      <Button
        variant={primary ? "primary" : "secondary"}
        icon={Download}
        onclick={() => ondownload(row.id)}
        >{t("image.download", {}, locale)}<span class="visually-hidden"
          >{" "}<bdi>{downloadName ?? name}</bdi></span
        ></Button
      >
    </div>
  {:else if phase.kind === "failed"}
    <p class="file-error">
      <Icon icon={CircleAlert} size={20} />
      <span>{errorMessage(phase, locale)}</span>
    </p>
  {:else if phase.kind === "cancelled"}
    <p class="file-status">{t("image.status.cancelled", {}, locale)}</p>
  {/if}
</FileRow>
