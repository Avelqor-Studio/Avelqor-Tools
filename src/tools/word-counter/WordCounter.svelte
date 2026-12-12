<!--
  The word counter's island: a text area counted as it is typed (src/lib/text/count.ts), the two
  reading speeds, and the counts, reading times and pages (word-tool.ts); Copy results, Download
  results and Clear text. The text is never written to the address or to storage, and never
  sent: a reload empties it. Long texts are counted once typing pauses, so each keystroke stays
  fast, and the word count is announced to screen readers once typing pauses.
-->
<script lang="ts">
  import { Copy, Download, Eraser } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import { saveBlob } from "../../lib/files/download";
  import { countText, type TextCounts } from "../../lib/text/count";
  import {
    CSV_FILE,
    defaultSpeeds,
    MAX_WPM,
    MIN_WPM,
    resultsCsv,
    type Speeds,
    speedError,
    summaryText,
    wordView,
  } from "./word-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  /** Shown for a reading time while its speed is not allowed. */
  const PENDING = "–";
  /**
   * Texts longer than this are counted once typing pauses rather than on every keystroke: one
   * count of 20,000 characters with accents takes about 2.5 ms on a desktop (measured in Node),
   * so an estimated 10 ms on a phone four times slower, within a frame.
   */
  const LONG_TEXT = 20_000;
  const EMPTY: TextCounts = {
    words: 0,
    characters: 0,
    charactersNoSpaces: 0,
    sentences: 0,
    paragraphs: 0,
  };

  let text = $state("");
  let speeds = $state<Speeds>(defaultSpeeds());
  let counts = $state<TextCounts>(EMPTY);
  let status = $state("");
  let edited = $state(false);
  let announcement = $state("");

  const view = $derived(wordView(counts, speeds, locale));
  const readingError = $derived(speedError(speeds.reading, locale));
  const aloudError = $derived(speedError(speeds.aloud, locale));

  $effect(() => {
    const value = text;
    if (value.length < LONG_TEXT) {
      counts = countText(value);
      return;
    }
    const timer = setTimeout(() => {
      counts = countText(value);
    }, 150);
    return () => clearTimeout(timer);
  });

  // After an edit, the word count is announced once, when typing pauses.
  $effect(() => {
    const words = view.words;
    if (!edited) return;
    const timer = setTimeout(() => {
      announcement = t("wc.line", { label: t("wc.words", {}, locale), value: words }, locale);
    }, 1000);
    return () => clearTimeout(timer);
  });

  /** Any edit makes a copied or saved result out of date. */
  function changed(): void {
    status = "";
    edited = true;
  }

  function clear(): void {
    text = "";
    changed();
    document.getElementById(`${uid}-text`)?.focus();
  }

  async function copyResults(): Promise<void> {
    // Counted now, so a long text's pending count is never copied out of date.
    const now = countText(text);
    try {
      await navigator.clipboard.writeText(
        summaryText(wordView(now, speeds, locale), speeds, locale),
      );
      status = t("wc.copied", {}, locale);
    } catch {
      status = t("wc.copyFailed", {}, locale);
    }
  }

  function download(): void {
    // The BOM lets Excel read the file as UTF-8 when it is opened by double-click.
    const csv = resultsCsv(countText(text), speeds, locale);
    saveBlob(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), CSV_FILE);
    status = t("wc.downloaded", { file: CSV_FILE }, locale);
  }
</script>

<div class="counter" oninput={changed}>
  <Field
    type="textarea"
    id={`${uid}-text`}
    label={t("wc.text", {}, locale)}
    hint={t("wc.text.hint", {}, locale)}
    rows={10}
    dir="auto"
    autocomplete="off"
    bind:value={text}
  />

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("wc.result", {}, locale)}</h2>
    <dl class="summary">
      <div class="item primary">
        <dt>{t("wc.words", {}, locale)}</dt>
        <dd class="figures" data-result="words">{view.words}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.characters", {}, locale)}</dt>
        <dd class="figures" data-result="characters">{view.characters}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.charactersNoSpaces", {}, locale)}</dt>
        <dd class="figures" data-result="characters-no-spaces">{view.charactersNoSpaces}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.sentences", {}, locale)}</dt>
        <dd class="figures" data-result="sentences">{view.sentences}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.paragraphs", {}, locale)}</dt>
        <dd class="figures" data-result="paragraphs">{view.paragraphs}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.readingTime", {}, locale)}</dt>
        <dd class="figures" data-result="reading">{view.readingTime ?? PENDING}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.aloudTime", {}, locale)}</dt>
        <dd class="figures" data-result="aloud">{view.aloudTime ?? PENDING}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.pagesSingle", {}, locale)}</dt>
        <dd class="figures" data-result="pages-single">{view.pagesSingle}</dd>
      </div>
      <div class="item">
        <dt>{t("wc.pagesDouble", {}, locale)}</dt>
        <dd class="figures" data-result="pages-double">{view.pagesDouble}</dd>
      </div>
    </dl>
    <p class="note">{t("wc.pages.note", {}, locale)}</p>
  </section>

  <fieldset class="speeds">
    <legend>{t("wc.speeds", {}, locale)}</legend>
    <Field
      type="number"
      label={t("wc.reading", {}, locale)}
      hint={t("wc.reading.hint", {}, locale)}
      error={readingError}
      required
      inputmode="numeric"
      min={MIN_WPM}
      max={MAX_WPM}
      step="1"
      bind:value={speeds.reading}
    />
    <Field
      type="number"
      label={t("wc.aloud", {}, locale)}
      hint={t("wc.aloud.hint", {}, locale)}
      error={aloudError}
      required
      inputmode="numeric"
      min={MIN_WPM}
      max={MAX_WPM}
      step="1"
      bind:value={speeds.aloud}
    />
  </fieldset>
  <p class="hidden" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="secondary" icon={Copy} onclick={copyResults}>{t("wc.copy", {}, locale)}</Button
    >
    <Button variant="secondary" icon={Download} onclick={download}
      >{t("wc.download", {}, locale)}</Button
    >
    <Button variant="ghost" icon={Eraser} onclick={clear}>{t("wc.clear", {}, locale)}</Button>
    <p class="status" role="status">{status}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .counter {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .counter :global(textarea) {
      min-block-size: 12rem;
    }

    .results {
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

    .summary {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-4);
      margin: 0;
    }

    .primary {
      grid-column: 1 / -1;
    }

    @container (min-inline-size: 36rem) {
      .summary {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }

    .item {
      display: grid;
      gap: var(--space-1);
      align-content: start;
    }

    dt {
      font-weight: var(--font-weight-medium);
    }

    dd {
      margin: 0;
    }

    .figures {
      overflow-wrap: anywhere;
      font-size: var(--font-size-lg);
      font-weight: var(--font-weight-bold);
    }

    /* The key result: text color, heavier and larger than the others. */
    .primary .figures {
      font-size: var(--font-size-xl);
      font-weight: var(--font-weight-extrabold);
    }

    .note {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .speeds {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .speeds > legend {
      margin-block-end: var(--space-2);
      padding: 0;
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-bold);
    }

    @container (min-inline-size: 36rem) {
      .speeds {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
        align-items: start;
      }
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .status {
      font-size: var(--font-size-sm);
    }

    .hidden {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
