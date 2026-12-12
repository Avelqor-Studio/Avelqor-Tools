<!--
  The days from today calculator's island: the start date (empty means today, with a Today button
  that empties it), Add or Subtract, the number of days with quick picks, and calendar days or
  weekdays only (days-tool.ts); the date with its weekday and the calendar days between, in
  weeks; Copy link and Reset. Today is known only once the island mounts: until then the figures
  show a dash in the same layout. As on the other date tools, the inputs reach the address only
  when the user copies the link.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import type { CivilDate } from "../../lib/time/date";
  import { DATE_MAX, DATE_MIN } from "../../lib/time/format";
  import { createFragmentSync } from "../../lib/url-state";
  import {
    codec,
    type DaysDraft,
    defaultDraft,
    type Direction,
    evaluate,
    MAX_DAYS,
    QUICK_PICKS,
    readFragment,
  } from "./days-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);
  /** Shown for every figure until today's date is known. */
  const PENDING = "–";

  let draft = $state<DaysDraft>(defaultDraft());
  /** Today on the visitor's device, once mounted. */
  let today = $state<CivilDate | null>(null);
  let edited = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  /** The draft the address describes after Copy link, or null when it holds no data. */
  let linkedTo: string | null = null;
  let announcement = $state("");

  const outcome = $derived(evaluate(draft, today, locale));
  const errors = $derived(outcome.ok === false ? outcome.errors : new Map<string, string>());
  const view = $derived(outcome.ok === true ? outcome.view : null);
  const numbers = $derived(new Intl.NumberFormat(locale, { numberingSystem: "latn" }));

  function localToday(now = new Date()): CivilDate {
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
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

  function fromToday(): void {
    draft = { ...draft, start: "" };
    changed();
  }

  function pick(days: number): void {
    draft = { ...draft, days, direction: "add" };
    changed();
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
    // The one place the inputs are written to the address. Invalid inputs make no link.
    if (outcome.ok === false) {
      copyStatus = t("df.link.invalid", {}, locale);
      return;
    }
    sync.update({
      start: draft.start,
      direction: draft.direction,
      days: draft.days ?? codec.defaults.days,
      weekdays: draft.weekdays,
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

  onMount(() => {
    today = localToday();
    // A tab left open past midnight counts from the new day when it is shown again.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = localToday();
      if (today?.day !== now.day || today.month !== now.month || today.year !== now.year)
        today = now;
    };
    document.addEventListener("visibilitychange", onVisible);
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("visibilitychange", onVisible);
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

  // After an edit, the new date is announced once typing pauses.
  $effect(() => {
    const date = view?.date;
    if (!edited || !date) return;
    const timer = setTimeout(() => {
      announcement = t("ln.announce", { label: t("df.date", {}, locale), value: date }, locale);
    }, 600);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <div class="start">
      <Field
        type="date"
        label={t("df.start", {}, locale)}
        hint={t("df.start.hint", {}, locale)}
        error={errors.get("start")}
        min={DATE_MIN}
        max={DATE_MAX}
        bind:value={draft.start}
      />
      <Button variant="secondary" size="sm" aria-describedby={`${uid}-today`} onclick={fromToday}
        >{t("df.today", {}, locale)}</Button
      >
      <span class="hidden" id={`${uid}-today`}>{t("df.today.hint", {}, locale)}</span>
    </div>
    <Field
      type="radio"
      segmented
      label={t("df.dir", {}, locale)}
      options={[
        { value: "add", label: t("df.dir.add", {}, locale) },
        { value: "subtract", label: t("df.dir.subtract", {}, locale) },
      ]}
      bind:value={
        () => draft.direction, (value) => (draft = { ...draft, direction: value as Direction })
      }
    />
    <div class="days">
      <Field
        type="number"
        label={t("df.days", {}, locale)}
        error={errors.get("days")}
        required
        inputmode="numeric"
        min="0"
        max={MAX_DAYS}
        step="1"
        bind:value={draft.days}
      />
      <div class="picks" role="group" aria-label={t("df.picks", {}, locale)}>
        {#each QUICK_PICKS as days (days)}
          <Button variant="secondary" size="sm" onclick={() => pick(days)}
            >{t("df.pick", { count: numbers.format(days) }, locale)}</Button
          >
        {/each}
      </div>
    </div>
    <Field
      type="radio"
      segmented
      label={t("df.count", {}, locale)}
      options={[
        { value: "days", label: t("df.count.days", {}, locale) },
        { value: "weekdays", label: t("df.count.weekdays", {}, locale) },
      ]}
      bind:value={
        () => (draft.weekdays ? "weekdays" : "days"),
        (value) => (draft = { ...draft, weekdays: value === "weekdays" })
      }
    />
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("df.result", {}, locale)}</h2>
    {#if outcome.ok === false}
      <p class="invalid">{t("ln.invalid", {}, locale)}</p>
    {:else}
      <dl class="summary">
        <div class="item primary">
          <dt>{t("df.date", {}, locale)}</dt>
          <dd class="figures" data-result="date">{view?.date ?? PENDING}</dd>
          <dd class="note" data-result="from">{view?.from ?? PENDING}</dd>
          {#if draft.weekdays}
            <dd class="note">{t("df.weekdays.note", {}, locale)}</dd>
          {/if}
        </div>
        <div class="item">
          <dt>{t("df.between", {}, locale)}</dt>
          <dd class="figures" data-result="days">{view?.days ?? PENDING}</dd>
        </div>
        <div class="item">
          <dt>{t("df.weeks", {}, locale)}</dt>
          <dd class="figures" data-result="weeks">{view?.weeks ?? PENDING}</dd>
        </div>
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

    .start,
    .days {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }

    .start > :global(:first-child),
    .days > :global(:first-child) {
      justify-self: stretch;
    }

    .picks {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    @container (min-inline-size: 36rem) {
      .inputs {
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
      gap: var(--space-4);
      margin: 0;
    }

    @container (min-inline-size: 36rem) {
      .summary {
        grid-template-columns: repeat(2, 1fr);
      }

      .primary {
        grid-column: 1 / -1;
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
