<!--
  The inflation calculator's island: amount, currency (USD, EUR or GBP) and two
  months, each a month and a year select. The months offered are the selected series' own; a month
  without a value or outside the series is disabled, and one from a link is kept and reported, never
  replaced by a neighbor. The page passes each series' months, gaps, credit line and the default
  months' index values (island-data.ts), so the server render shows the default result; the full
  dataset loads with loadCpiDataset() after hydration, with a loading and an error state. Results
  follow DEBOUNCE_MS after the last change and are removed while any field is invalid; state lives
  in the fragment from valid input only; the headline is announced; Copy link and
  Reset as on the other finance pages. Inputs, results and actions hydrate as deferred parts, and
  the link, browser locale and dataset wait for afterHydration. Month names follow
  the page language; money and percentages the browser locale once mounted.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import Button from "../../components/core/Button.svelte";
  import Deferred from "../../components/core/Deferred.svelte";
  import { afterHydration } from "../../components/core/deferred-queue";
  import Field from "../../components/core/Field.svelte";
  import { cpiValue, loadCpiDataset } from "../../data/cpi";
  import type { CpiDataset } from "../../data/cpi/schema";
  import {
    browserLocale,
    contentFormatters,
    i18nConfig,
    type Locale,
    t,
    toolFormatters,
  } from "../../i18n";
  import { minorDigits } from "../../lib/finance/currency";
  import {
    amountRule,
    CHANGE_DECIMALS,
    type InflationCurrency,
    MAX_AMOUNT,
  } from "../../lib/finance/inflation";
  import { createFragmentSync, type StateOf } from "../../lib/url-state";
  import { shareState } from "../loan-calculator/loan-tool";
  import {
    ANNOUNCE_MS,
    beforeEuro,
    beforeUkCpi,
    codec,
    currencyOptions,
    DEBOUNCE_MS,
    decodeState,
    evaluate,
    type FIELDS,
    type InflationDraft,
    type InflationFormats,
    type IslandData,
    joinPeriod,
    monthChoices,
    numberValue,
    periodParts,
    shareCodec,
    shownCurrency,
    throughText,
    yearChoices,
  } from "./inflation-tool";

  interface Props {
    data: IslandData;
    locale?: Locale;
  }

  let { data, locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const defaults = (): InflationDraft => ({ ...codec.defaults }) as InflationDraft;
  // Every shared link carries both months (shareCodec); the default state stays an empty fragment.
  const sync = createFragmentSync(shareCodec);

  let draft = $state<InflationDraft>(defaults());
  let committed = $state<InflationDraft>(defaults());
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  let root: HTMLDivElement;
  let edited = $state(false);
  let hydrated = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");
  /** The full dataset once loaded; until then the page's default-month values (`seed`). */
  let dataset = $state.raw<CpiDataset | null>(null);
  let loading = $state<"idle" | "loading" | "failed">("idle");

  const currency = $derived(shownCurrency(committed["currency"], formatLocale ?? locale));
  const selectedCurrency = $derived(shownCurrency(draft["currency"], formatLocale ?? locale));
  const settled = $derived(JSON.stringify(draft) === JSON.stringify(committed));
  const formats = $derived(
    formatLocale === null ? contentFormatters(locale) : toolFormatters(formatLocale),
  );
  const plain = $derived(formats.number());
  const digits = $derived(minorDigits(currency));
  const money = $derived(
    formats.number({
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }),
  );
  // Percent units (99.95 means 99.95 %), so "unit" and not "percent", which would print 9,995 %.
  const percentOptions: Intl.NumberFormatOptions = {
    style: "unit",
    unit: "percent",
    minimumFractionDigits: CHANGE_DECIMALS,
    maximumFractionDigits: CHANGE_DECIMALS,
  };
  const percent = $derived(formats.number(percentOptions));
  const change = $derived(formats.number({ ...percentOptions, signDisplay: "exceptZero" }));
  const format = $derived<InflationFormats>({
    money: money.format,
    change: change.format,
    percent: percent.format,
    number: plain.format,
  });

  function lookup(code: InflationCurrency, period: string): number | undefined {
    const series = dataset?.currencies[code];
    const value = series ? cpiValue(series, period) : data[code].seed[period];
    return typeof value === "number" ? value : undefined;
  }

  const outcome = $derived(evaluate(committed, { currency, locale, format, data, lookup }));
  const errors = $derived(outcome.kind === "invalid" ? outcome.errors : new Map<string, string>());
  const primary = $derived(
    outcome.kind === "ok" ? outcome.items.find((item) => item.primary) : undefined,
  );
  const series = $derived(data[selectedCurrency]);
  const euroNote = $derived(beforeEuro(currency, committed));
  const ukCpiNote = $derived(beforeUkCpi(currency, committed));

  /**
   * Marks a year select invalid when its month's error comes from the year itself (outside the
   * series: a disabled year choice). Field sets aria-invalid only from its own error, and the
   * message stays on the month select, so it is not shown twice.
   */
  const yearInvalid =
    (invalid: boolean): Attachment<HTMLElement> =>
    (element) => {
      const select = element.tagName === "SELECT" ? element : element.querySelector("select");
      if (invalid) select?.setAttribute("aria-invalid", "true");
      else select?.removeAttribute("aria-invalid");
    };

  function restore(hash: string): void {
    const { state, replaced } = decodeState(hash);
    draft = { ...state };
    committed = { ...state };
    linkIssues = replaced;
  }

  function reset(): void {
    draft = defaults();
    committed = defaults();
    linkIssues = false;
    copyStatus = "";
    announcement = "";
    sync.update(codec.defaults);
    sync.flush();
  }

  async function copyLink(): Promise<void> {
    sync.flush();
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyStatus = t("ln.linkCopied", {}, locale);
    } catch {
      copyStatus = t("ln.copyFailed", {}, locale);
    }
  }

  function changed(): void {
    edited = true;
    copyStatus = "";
  }

  function load(): void {
    loading = "loading";
    loadCpiDataset().then(
      (loaded) => {
        dataset = loaded;
        loading = "idle";
      },
      () => {
        loading = "failed";
      },
    );
  }

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    // After the deferred parts have hydrated, in a task of its own.
    const cancel = afterHydration(root, () => {
      onHash();
      formatLocale = browserLocale();
      hydrated = true;
      load();
    });
    window.addEventListener("hashchange", onHash);
    return () => {
      cancel();
      window.removeEventListener("hashchange", onHash);
      sync.dispose();
    };
  });

  // Debounce: results follow the draft DEBOUNCE_MS after the last change. The first run commits
  // only when the draft differs from what the results show: a value typed before hydration.
  let firstRun = true;
  $effect(() => {
    const next = $state.snapshot(draft) as InflationDraft;
    if (firstRun) {
      firstRun = false;
      if (untrack(() => settled)) return;
    }
    const timer = setTimeout(() => {
      committed = next;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  // Fragment, from valid input only: an invalid value is never shared.
  $effect(() => {
    if (formatLocale === null || outcome.kind === "invalid") return;
    const state = shareState(committed, codec.defaults, formatLocale);
    sync.update(state as StateOf<typeof FIELDS>);
  });

  // Screen readers hear the headline figure once input has been quiet for ANNOUNCE_MS. Any change
  // cancels the pending announcement; invalid input clears it, so a stale value is never read.
  $effect(() => {
    if (!hydrated) return;
    if (!primary) {
      announcement = "";
      return;
    }
    const { label, value } = primary;
    if (!edited || !settled) return;
    const timer = setTimeout(() => {
      announcement = t("ln.announce", { label, value }, locale);
    }, ANNOUNCE_MS);
    return () => clearTimeout(timer);
  });
</script>

{#snippet period(key: "from" | "to")}
  {@const parts = periodParts(draft[key])}
  {@const years = yearChoices(series, parts.year)}
  {@const yearOutside = years.some((year) => year.value === parts.year && year.disabled)}
  <div
    class="period"
    role="group"
    aria-labelledby={`${uid}-${key}`}
    aria-describedby={`${uid}-${key}-hint`}
  >
    <span class="group-label" id={`${uid}-${key}`}>
      {t(key === "from" ? "in.from" : "in.to", {}, locale)}
    </span>
    <p class="group-hint" id={`${uid}-${key}-hint`}>
      {t(key === "from" ? "in.from.hint" : "in.to.hint", {}, locale)}
    </p>
    <div class="pair">
      <Field
        type="select"
        label={t("in.month", {}, locale)}
        error={errors.get(key)}
        options={monthChoices(series, parts.year, locale)}
        bind:value={
          () => parts.month,
          (month) => {
            draft[key] = joinPeriod(parts.year, month);
          }
        }
      />
      <Field
        type="select"
        label={t("in.year", {}, locale)}
        options={years}
        {@attach yearInvalid(errors.has(key) && yearOutside)}
        bind:value={
          () => parts.year,
          (year) => {
            draft[key] = joinPeriod(year, parts.month);
          }
        }
      />
    </div>
  </div>
{/snippet}

<div class="calculator" bind:this={root}>
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <!-- Each field, the results and the actions hydrate as parts of their own. -->
  <div class="inputs" oninput={changed}>
    <Deferred>
      <Deferred>
        <Field
          type="number"
          label={t("in.amount", {}, locale)}
          hint={t("in.amount.hint", {}, locale)}
          error={errors.get("amount")}
          required
          inputmode="decimal"
          min={amountRule(currency).min}
          max={MAX_AMOUNT}
          step="any"
          bind:value={
            () => numberValue(draft["amount"]),
            (value) => {
              draft["amount"] = value ?? null;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("ln.currency", {}, locale)}
          hint={t("in.currency.hint", {}, locale)}
          error={errors.get("currency")}
          options={currencyOptions(locale)}
          bind:value={
            () => selectedCurrency,
            (code) => {
              draft["currency"] = code;
            }
          }
        />
      </Deferred>
      <Deferred>
        {@render period("from")}
      </Deferred>
      <Deferred>
        {@render period("to")}
      </Deferred>
    </Deferred>
  </div>

  <section
    class="results"
    aria-labelledby={`${uid}-results`}
    aria-busy={outcome.kind === "pending" && loading !== "failed"}
  >
    <h2 id={`${uid}-results`}>{t("ln.results", {}, locale)}</h2>
    <Deferred>
      {#if outcome.kind === "ok"}
        <p class="message" data-result="message">{outcome.message}</p>
        <dl class="summary">
          {#each outcome.items as item (item.key)}
            <div class={["item", item.primary && "primary"]}>
              <dt>{item.label}</dt>
              <dd class="figures" data-result={item.key}>{item.value}</dd>
              {#if item.note}
                <dd class="note">{item.note}</dd>
              {/if}
            </div>
          {/each}
        </dl>
      {:else if outcome.kind === "pending"}
        <p class="invalid" role="status" data-result="status">
          {t(loading === "failed" ? "in.loadError" : "in.loading", {}, locale)}
        </p>
      {:else}
        <p class="invalid">{t("ln.invalid", {}, locale)}</p>
      {/if}
      {#if euroNote}
        <p class="note" data-result="euro">{t("in.note.euro", {}, locale)}</p>
      {/if}
      {#if ukCpiNote}
        <p class="note" data-result="gbp">{t("in.note.gbp", {}, locale)}</p>
      {/if}
      <p class="note" data-result="through">
        {throughText(currency, data, locale)}
        {data[currency].attribution}
      </p>
    </Deferred>
  </section>
  <p class="announcer" role="status" data-announcer>{announcement}</p>

  <Deferred>
    <div class="actions">
      <Button variant="secondary" icon={Copy} onclick={copyLink}
        >{t("ln.copyLink", {}, locale)}</Button
      >
      <Button variant="ghost" icon={RotateCcw} onclick={reset}>{t("ln.reset", {}, locale)}</Button>
      <p class="copy-status" role="status">{copyStatus}</p>
    </div>
  </Deferred>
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

    .period {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
    }

    .group-label {
      font-weight: var(--font-weight-medium);
    }

    .group-hint {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .pair {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      gap: var(--space-3);
      align-items: start;
    }

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
      }

      .pair {
        column-gap: var(--space-6);
        grid-template-columns: 1fr 1fr;
      }

      /* Each month spans the row, so its month and year line up under the amount and currency. */
      .period {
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

    .note {
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-regular);
      color: var(--muted);
    }

    dd {
      margin: 0;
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
