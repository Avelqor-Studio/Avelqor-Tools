<!--
  The days between dates calculator's island: the two dates (each with a Today button) and
  "count both dates" (days-tool.ts); the days, the same span in weeks and in years, months and
  days, and the weekdays; Copy link and Reset. As on the age calculator, the dates reach the
  address only when the user copies the link.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import { formatIsoDate } from "../../lib/time/date";
  import { DATE_MAX, DATE_MIN } from "../../lib/time/format";
  import { createFragmentSync } from "../../lib/url-state";
  import { codec, type DaysDraft, defaultDraft, evaluate, readFragment } from "./days-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<DaysDraft>(defaultDraft());
  let edited = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  /** The draft the address describes after Copy link, or null when it holds no data. */
  let linkedTo: string | null = null;
  let announcement = $state("");

  const outcome = $derived(evaluate(draft, locale));
  const errors = $derived(outcome.ok === false ? outcome.errors : new Map<string, string>());
  const view = $derived(outcome.ok === true ? outcome.view : null);
  const items = $derived([
    { key: "weeks", label: t("db.weeks", {}, locale), value: view?.weeks },
    { key: "span", label: t("db.ymd", {}, locale), value: view?.span },
    {
      key: "weekdays",
      label: t("db.weekdays", {}, locale),
      value: view?.weekdays,
      note: t("db.weekdays.note", {}, locale),
    },
  ]);

  /** Today on the visitor's device, as a date input writes it. */
  function today(now = new Date()): string {
    return formatIsoDate({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
    });
  }

  function setToday(field: "start" | "end"): void {
    draft = { ...draft, [field]: today() };
    changed();
  }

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

  async function copyLink(): Promise<void> {
    // The one place the dates are written to the address. Invalid inputs make no link.
    if (outcome.ok === false) {
      copyStatus = t("db.link.invalid", {}, locale);
      return;
    }
    sync.update({ start: draft.start, end: draft.end, both: draft.both });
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

  // After an edit, the new count is announced once typing pauses, with the swap note if any.
  $effect(() => {
    const days = view?.days;
    const swapped = view?.swapped;
    if (!edited || !days) return;
    const timer = setTimeout(() => {
      const count = t("ln.announce", { label: t("db.days", {}, locale), value: days }, locale);
      announcement = swapped ? `${swapped} ${count}` : count;
    }, 600);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <div class="date">
      <Field
        type="date"
        label={t("db.start", {}, locale)}
        error={errors.get("start")}
        required
        min={DATE_MIN}
        max={DATE_MAX}
        bind:value={draft.start}
      />
      <Button
        variant="secondary"
        size="sm"
        aria-describedby={`${uid}-today-start`}
        onclick={() => setToday("start")}>{t("db.today", {}, locale)}</Button
      >
      <span class="hidden" id={`${uid}-today-start`}>{t("db.today.start", {}, locale)}</span>
    </div>
    <div class="date">
      <Field
        type="date"
        label={t("db.end", {}, locale)}
        error={errors.get("end")}
        required
        min={DATE_MIN}
        max={DATE_MAX}
        bind:value={draft.end}
      />
      <Button
        variant="secondary"
        size="sm"
        aria-describedby={`${uid}-today-end`}
        onclick={() => setToday("end")}>{t("db.today", {}, locale)}</Button
      >
      <span class="hidden" id={`${uid}-today-end`}>{t("db.today.end", {}, locale)}</span>
    </div>
    <div class="both">
      <Field
        type="checkbox"
        label={t("db.both", {}, locale)}
        hint={t("db.both.hint", {}, locale)}
        bind:checked={draft.both}
      />
    </div>
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("db.result", {}, locale)}</h2>
    {#if outcome.ok === false || !view}
      <p class="invalid">{t("ln.invalid", {}, locale)}</p>
    {:else}
      {#if view.swapped}
        <p class="message" data-result="swapped">{view.swapped}</p>
      {/if}
      <dl class="summary">
        <div class="item primary">
          <dt>{t("db.days", {}, locale)}</dt>
          <dd class="figures" data-result="days">{view.days}</dd>
          <dd class="note" data-result="range">{view.range}</dd>
        </div>
        {#each items as item (item.key)}
          <div class="item">
            <dt>{item.label}</dt>
            <dd class="figures" data-result={item.key}>{item.value}</dd>
            {#if item.note}
              <dd class="note">{item.note}</dd>
            {/if}
          </div>
        {/each}
      </dl>
    {/if}
  </section>
  <p class="hidden" role="status" data-announcer>{announcement}</p>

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
    .calculator {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .inputs {
      display: grid;
      gap: var(--space-4);
    }

    .date {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }

    .date > :global(:first-child) {
      justify-self: stretch;
    }

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
        align-items: start;
      }

      .both {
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
      gap: var(--space-4);
      padding: var(--space-6);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .message {
      font-weight: var(--font-weight-medium);
    }

    .summary {
      display: grid;
      gap: var(--space-4);
      margin: 0;
    }

    @container (min-inline-size: 36rem) {
      .summary {
        grid-template-columns: repeat(2, 1fr);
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

    .note {
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-regular);
      color: var(--muted);
    }

    .figures {
      overflow-wrap: anywhere;
      font-size: var(--font-size-lg);
      font-weight: var(--font-weight-bold);
    }

    /* The key result: text color, heavier than the others. */
    .primary .figures {
      font-weight: var(--font-weight-extrabold);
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
