<!--
  The number to words island: the number, how it is written (words, an amount of money or a
  check's amount line), the currency for money, British "and" and the letter case (words-tool.ts);
  the words with the number as it was read; Copy words, Copy link and Reset. The words are in the
  server HTML for the default number. As on the calculators, the inputs reach the address only
  when the user copies the link.
-->
<script lang="ts">
  import { Copy, Link, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
  import {
    CURRENCIES,
    type Currency,
    LETTER_CASES,
    type LetterCase,
  } from "../../lib/text/number-words";
  import { createFragmentSync } from "../../lib/url-state";
  import {
    codec,
    defaultDraft,
    evaluate,
    MAX_LENGTH,
    readFragment,
    STYLES,
    type Style,
    usesAnd,
    usesOnly,
    type WordsDraft,
  } from "./words-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<WordsDraft>(defaultDraft());
  let edited = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  /** The draft the address describes after Copy link, or null when it holds no data. */
  let linkedTo: string | null = null;
  let announcement = $state("");

  const outcome = $derived(evaluate(draft, locale));
  const view = $derived(outcome.ok ? outcome.view : null);

  const label = (key: string): string => t(key as UiKey, {}, locale);

  function restore(hash: string): void {
    const { draft: state, invalid } = readFragment(hash);
    draft = state;
    linkIssues = invalid;
    linkedTo = JSON.stringify(state);
  }

  function changed(): void {
    copyStatus = "";
    edited = true;
  }

  function reset(): void {
    draft = defaultDraft();
    linkIssues = false;
    copyStatus = "";
    announcement = "";
    edited = false;
    linkedTo = null;
    sync.update(codec.defaults);
    sync.flush();
  }

  async function copyWords(): Promise<void> {
    if (!view) return;
    try {
      await navigator.clipboard.writeText(view.words);
      copyStatus = t("nw.wordsCopied", {}, locale);
    } catch {
      copyStatus = t("nw.copyWordsFailed", {}, locale);
    }
  }

  async function copyLink(): Promise<void> {
    // The one place the inputs are written to the address. An invalid number makes no link.
    if (!outcome.ok) {
      copyStatus = t("nw.link.invalid", {}, locale);
      return;
    }
    sync.update({ ...draft });
    linkedTo = JSON.stringify(draft);
    sync.flush();
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyStatus = t("ln.linkCopied", {}, locale);
    } catch {
      copyStatus = t("ln.copyFailed", {}, locale);
    }
  }

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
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

  // After an edit, the words are announced once typing pauses.
  $effect(() => {
    const words = view?.words;
    if (!edited || !words) return;
    const timer = setTimeout(() => {
      announcement = t("ln.announce", { label: t("nw.words", {}, locale), value: words }, locale);
    }, 600);
    return () => clearTimeout(timer);
  });
</script>

<div class="converter">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <div class="number">
      <Field
        type="text"
        label={t("nw.number", {}, locale)}
        hint={t("nw.number.hint", {}, locale)}
        error={outcome.ok ? undefined : outcome.error}
        required
        inputmode="decimal"
        autocomplete="off"
        spellcheck="false"
        maxlength={MAX_LENGTH}
        bind:value={draft.number}
      />
    </div>
    <Field
      type="radio"
      segmented
      label={t("nw.style", {}, locale)}
      options={STYLES.map((value) => ({ value, label: label(`nw.style.${value}`) }))}
      bind:value={() => draft.style, (value) => (draft = { ...draft, style: value as Style })}
    />
    {#if draft.style === "currency"}
      <Field
        type="select"
        label={t("nw.currency", {}, locale)}
        options={CURRENCIES.map((value) => ({ value, label: label(`nw.currency.${value}`) }))}
        bind:value={
          () => draft.currency, (value) => (draft = { ...draft, currency: value as Currency })
        }
      />
    {/if}
    <Field
      type="select"
      label={t("nw.case", {}, locale)}
      options={LETTER_CASES.map((value) => ({ value, label: label(`nw.case.${value}`) }))}
      bind:value={
        () => draft.letterCase, (value) => (draft = { ...draft, letterCase: value as LetterCase })
      }
    />
    <Field
      type="checkbox"
      label={t("nw.and", {}, locale)}
      hint={t("nw.and.hint", {}, locale)}
      disabled={!usesAnd(draft.style)}
      bind:checked={draft.and}
    />
    {#if usesOnly(draft.style)}
      <Field
        type="checkbox"
        label={t("nw.only", {}, locale)}
        hint={t("nw.only.hint", {}, locale)}
        bind:checked={draft.only}
      />
    {/if}
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("nw.result", {}, locale)}</h2>
    {#if view}
      <p class="words" data-result="words">{view.words}</p>
      <p class="note" data-result="read">{t("nw.read", { number: view.read }, locale)}</p>
      {#if view.pointHint}
        <p class="note" data-result="hint">{view.pointHint}</p>
      {/if}
      {#if draft.style === "check"}
        <p class="note">{t("nw.check.note", {}, locale)}</p>
      {/if}
    {:else}
      <p class="invalid">{t("ln.invalid", {}, locale)}</p>
    {/if}
  </section>
  <p class="hidden" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="primary" icon={Copy} disabled={!view} onclick={copyWords}
      >{t("nw.copyWords", {}, locale)}</Button
    >
    <Button variant="secondary" icon={Link} onclick={copyLink}
      >{t("ln.copyLink", {}, locale)}</Button
    >
    <Button variant="ghost" icon={RotateCcw} onclick={reset}>{t("ln.reset", {}, locale)}</Button>
    <p class="copy-status" role="status">{copyStatus}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .converter {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .inputs {
      display: grid;
      gap: var(--space-4);
    }

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
        align-items: start;
      }

      .number {
        grid-column: 1 / -1;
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

    .results {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--space-3);
      padding: var(--space-6);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .words {
      overflow-wrap: anywhere;
      font-size: var(--font-size-lg);
      font-weight: var(--font-weight-extrabold);
    }

    .note {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .invalid {
      color: var(--muted);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .copy-status {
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
