<!--
  One file of an image converter page: its status, each output with its size
  and download (one, or one per page), its notes, or a specific error, inside the shared FileRow.
  A wrong-format refusal links to the page that converts that file. Notes are tied to
  the row with aria-describedby.
-->
<script lang="ts">
  import { CircleAlert, CircleCheck, Download } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import FileRow from "../../components/core/FileRow.svelte";
  import Icon from "../../components/core/Icon.svelte";
  import { type Locale, t, tParts } from "../../i18n";
  import type { FormatId } from "../../lib/image/formats";
  import type { ConverterPreset, PresetId } from "./presets";
  import {
    errorMessage,
    formatName,
    noteMessage,
    type Output,
    pairName,
    resultDetails,
    type Row,
    wrongInputLink,
  } from "./state";

  interface Props {
    row: Row;
    locale: Locale;
    preset: ConverterPreset;
    /** Live converter pages by id, for wrong-input links. */
    links: Readonly<Partial<Record<PresetId, string>>>;
    /** This row's outputs with their download names. */
    outputs: readonly Output[];
    /** The Download is the page's primary action (the only output, nothing to convert). */
    primary: boolean;
    /** Id of the Remove button, so the island can move focus to it. */
    removeId: string;
    onremove: (id: number) => void;
    ondownload: (output: Output) => void;
  }

  let { row, locale, preset, links, outputs, primary, removeId, onremove, ondownload }: Props =
    $props();

  const uid = $props.id();
  const phase = $derived(row.phase);
  const name = $derived(row.file.name);
  const notes = $derived(
    phase.kind === "converted" ? [...new Set(phase.results.flatMap((result) => result.notes))] : [],
  );
  const noteId = (i: number) => `${uid}-note-${i}`;
  const describedBy = $derived(notes.map((_, i) => noteId(i)).join(" ") || undefined);
  const link = $derived(phase.kind === "failed" ? wrongInputLink(phase, preset, links) : null);
</script>

<FileRow
  {name}
  size={phase.kind === "converted" ? null : row.file.size}
  {locale}
  removeLabel={t("image.remove", {}, locale)}
  {removeId}
  onremove={() => onremove(row.id)}
  {describedBy}
>
  {#if phase.kind === "ready"}
    <p class="file-status">{t("convert.status.ready", {}, locale)}</p>
  {:else if phase.kind === "queued"}
    <p class="file-status">{t("convert.status.queued", {}, locale)}</p>
  {:else if phase.kind === "converting"}
    <p class="file-status">{t("convert.status.converting", {}, locale)}</p>
  {:else if phase.kind === "converted"}
    <div class="file-result">
      {#each outputs as output (output.index)}
        {@const details = resultDetails(
          row.file.size,
          output.result,
          locale,
          outputs.length > 1 ? { index: output.index, count: outputs.length } : undefined,
        )}
        <p class="file-ok">
          <Icon icon={CircleCheck} size={20} />
          <span>{details.heading}</span>
        </p>
        <p class="file-note" data-result>
          <span aria-hidden="true">{details.text}</span><span class="visually-hidden"
            >{details.spoken}</span
          >
        </p>
        <Button
          variant={primary ? "primary" : "secondary"}
          icon={Download}
          onclick={() => ondownload(output)}
          >{t("image.download", {}, locale)}<span class="visually-hidden"
            >{" "}<bdi>{output.name}</bdi></span
          ></Button
        >
      {/each}
      {#if phase.results[0]}
        {@const first = phase.results[0]}
        {#each notes as note, i (note)}
          <p class="file-note" id={noteId(i)}>{noteMessage(note, first, locale)}</p>
        {/each}
      {/if}
    </div>
  {:else if phase.kind === "failed"}
    <p class="file-error">
      <Icon icon={CircleAlert} size={20} />
      <span>
        {#if link}
          {#each tParts("convert.error.wrong-input.link", locale) as part, i (i)}
            {#if "text" in part}{part.text}{:else if part.param === "link"}<a href={link.href}
                >{pairName(link.page, locale)}</a
              >{:else}{formatName(phase.detail as FormatId, locale)}{/if}
          {/each}
        {:else}
          {errorMessage(phase, locale)}
        {/if}
      </span>
    </p>
  {:else if phase.kind === "cancelled"}
    <p class="file-status">{t("image.status.cancelled", {}, locale)}</p>
  {/if}
</FileRow>
