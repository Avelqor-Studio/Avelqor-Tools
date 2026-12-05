<!--
  One file of the EXIF remover: what was found, the verified result
  with its download, or a specific error. Coordinates enter the DOM only once revealed. Metadata
  values are text in <bdi>, so bidi characters in them can't reorder the surrounding line. The
  name, size and Remove come from the shared FileRow (components/core).
-->
<script lang="ts">
  import { CircleAlert } from "lucide";
  import { check, download } from "../../icons";
  import Button from "../../components/core/Button.svelte";
  import { formatBytes } from "../../components/core/dropzone";
  import SharedRow from "../../components/core/FileRow.svelte";
  import Icon from "../../components/core/Icon.svelte";
  import { type Locale, t, tParts } from "../../i18n";
  import { hasFindings } from "./findings";
  import { errorMessage, findingsOf, formatPosition, keptMessage, type Row } from "./state";

  interface Props {
    row: Row;
    locale: Locale;
    heicHref: string | null;
    /** The Remove button's id, so the island can move focus to it after another row is removed. */
    removeId: string;
    onreveal: (id: number) => void;
    onremove: (id: number) => void;
    ondownload: (id: number) => void;
  }

  let { row, locale, heicHref, removeId, onreveal, onremove, ondownload }: Props = $props();

  const uid = $props.id();
  const coordsId = `${uid}-coords`;
  const phase = $derived(row.phase);
  const findings = $derived(findingsOf(row.phase));
  const name = $derived(row.file.name);
  const altitude = $derived(
    findings?.gps?.altitude == null
      ? null
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(findings.gps.altitude),
  );
</script>

<SharedRow
  {name}
  size={row.file.size}
  {locale}
  removeLabel={t("exif.remove", {}, locale)}
  {removeId}
  onremove={() => onremove(row.id)}
>
  {#if phase.kind === "scanning"}
    <p class="file-status">{t("exif.status.scanning", {}, locale)}</p>
  {/if}

  {#if findings}
    <div class="found">
      <h4>{t("exif.found.title", {}, locale)}</h4>
      {#if !findings.complete}
        <p class="file-note">{t("exif.found.incomplete", {}, locale)}</p>
      {/if}
      {#if hasFindings(findings)}
        <dl>
          {#if findings.gps}
            <div>
              <dt>{t("exif.field.location", {}, locale)}</dt>
              <dd>
                {#if findings.gps.position}
                  <span>{t("exif.location.present", {}, locale)}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-expanded={row.reveal}
                    aria-controls={coordsId}
                    onclick={() => onreveal(row.id)}
                    >{t(
                      row.reveal ? "exif.location.hide" : "exif.location.show",
                      {},
                      locale,
                    )}</Button
                  >
                  <div id={coordsId} class="coords" hidden={!row.reveal}>
                    {#if row.reveal}
                      <p>{formatPosition(findings.gps.position, locale)}</p>
                      {#if altitude !== null}
                        <p>{t("exif.location.altitude", { altitude }, locale)}</p>
                      {/if}
                    {/if}
                  </div>
                {:else}
                  {t("exif.location.unreadable", {}, locale)}
                {/if}
              </dd>
            </div>
          {/if}
          {#if findings.device}
            <div>
              <dt>{t("exif.field.device", {}, locale)}</dt>
              <dd>
                {#if findings.device.make || findings.device.model}
                  <bdi
                    >{[findings.device.make, findings.device.model].filter(Boolean).join(" ")}</bdi
                  >
                {/if}
                {#if findings.device.serial}
                  <span class="extra">{t("exif.device.serial", {}, locale)}</span>
                {/if}
              </dd>
            </div>
          {/if}
          {#if findings.taken}
            <div>
              <dt>{t("exif.field.taken", {}, locale)}</dt>
              <dd><bdi>{findings.taken}</bdi></dd>
            </div>
          {/if}
          {#if findings.otherDates.length > 0}
            <div>
              <dt>{t("exif.field.otherDates", {}, locale)}</dt>
              <dd>
                {#each findings.otherDates as date (date)}<bdi class="item">{date}</bdi>{/each}
              </dd>
            </div>
          {/if}
          {#if findings.software}
            <div>
              <dt>{t("exif.field.software", {}, locale)}</dt>
              <dd><bdi>{findings.software}</bdi></dd>
            </div>
          {/if}
          {#if findings.authors.length > 0}
            <div>
              <dt>{t("exif.field.authors", {}, locale)}</dt>
              <dd>
                {#each findings.authors as author (author)}<bdi class="item">{author}</bdi>{/each}
              </dd>
            </div>
          {/if}
          {#if findings.thumbnail}
            <div>
              <dt>{t("exif.field.thumbnail", {}, locale)}</dt>
              <dd>{t("exif.thumbnail.value", {}, locale)}</dd>
            </div>
          {/if}
          {#if findings.xmp}
            <div>
              <dt>{t("exif.field.xmp", {}, locale)}</dt>
              <dd>{t("exif.present", {}, locale)}</dd>
            </div>
          {/if}
          {#if findings.iptc}
            <div>
              <dt>{t("exif.field.iptc", {}, locale)}</dt>
              <dd>{t("exif.present", {}, locale)}</dd>
            </div>
          {/if}
          {#if findings.c2pa}
            <div>
              <dt>{t("exif.field.c2pa", {}, locale)}</dt>
              <dd>{t("exif.present", {}, locale)}</dd>
            </div>
          {/if}
          {#if findings.comments > 0}
            <div>
              <dt>{t("exif.field.comments", {}, locale)}</dt>
              <dd>{new Intl.NumberFormat(locale).format(findings.comments)}</dd>
            </div>
          {/if}
          {#if findings.otherExif}
            <div>
              <dt>{t("exif.field.otherExif", {}, locale)}</dt>
              <dd>{t("exif.otherExif.value", {}, locale)}</dd>
            </div>
          {/if}
          {#if findings.extraImages}
            <div>
              <dt>{t("exif.field.extraImages", {}, locale)}</dt>
              <dd>{t("exif.extraImages.value", {}, locale)}</dd>
            </div>
          {/if}
        </dl>
      {:else}
        <p>{t("exif.found.none", {}, locale)}</p>
      {/if}
    </div>
  {/if}

  {#if phase.kind === "cleaning"}
    <p class="file-status">{t("exif.status.cleaning", {}, locale)}</p>
  {:else if phase.kind === "verified"}
    {@const kept = keptMessage(phase.cleaned.after, locale)}
    <div class="file-result">
      <p class="file-ok">
        <Icon icon={check} size={20} />
        <span>{t("exif.verified", {}, locale)}</span>
      </p>
      {#if kept}<p>{kept}</p>{/if}
      <p class="file-note">
        {t("exif.removed", { size: formatBytes(phase.cleaned.removedBytes, locale) }, locale)}
      </p>
      {#if phase.findings.sizeMayChange}
        <p class="file-note">{t("exif.sizeNote", {}, locale)}</p>
      {/if}
      <Button icon={download} onclick={() => ondownload(row.id)}
        >{t("exif.download", {}, locale)}<span class="visually-hidden">{" "}<bdi>{name}</bdi></span
        ></Button
      >
    </div>
  {:else if phase.kind === "failed"}
    <p class="file-error">
      <Icon icon={CircleAlert} size={20} />
      <span>
        {#if phase.code === "heic" && heicHref}
          {#each tParts("exif.error.heic", locale) as part, i (i)}
            {#if "text" in part}{part.text}{:else}<a href={heicHref}
                >{t("exif.error.heic.link", {}, locale)}</a
              >{/if}
          {/each}
        {:else}
          {errorMessage(phase.code, phase.detail, locale)}
        {/if}
      </span>
    </p>
  {:else if phase.kind === "cancelled"}
    <p class="file-status">{t("exif.status.cancelled", {}, locale)}</p>
  {/if}
</SharedRow>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .extra {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    h4 {
      margin: 0;
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-bold);
    }

    .found {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
    }

    dl {
      display: grid;
      gap: var(--space-2);
      margin: 0;
    }

    dl > div {
      display: grid;
      gap: var(--space-1);
      min-inline-size: 0;
    }

    dt {
      font-weight: var(--font-weight-medium);
    }

    dd {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }

    .item {
      display: block;
      flex-basis: 100%;
    }

    .coords {
      flex-basis: 100%;
    }
  }
</style>
