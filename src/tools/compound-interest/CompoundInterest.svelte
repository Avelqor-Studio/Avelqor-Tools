<!--
  Compound interest island. Fields hold the draft; results
  follow DEBOUNCE_MS after the last change and are removed while any field is invalid. State lives
  in the fragment (replaceState only) and is published for the next-step card,
  both from valid input only. The server render and the first client render format in the page
  locale and its currency (USD in English, SAR in Arabic: `currencyLocale`), as the worked example
  does; after mount the browser locale and currency take over. The schedule and its CSV
  downloads (Schedule.svelte) render from valid input only. The YMYL notice is ToolLayout's,
  not the island's.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import StackedBars from "../../components/charts/StackedBars.svelte";
  import type { Ticks } from "../../components/charts/scale";
  import Button from "../../components/core/Button.svelte";
  import Deferred from "../../components/core/Deferred.svelte";
  import { afterHydration } from "../../components/core/deferred-queue";
  import Field from "../../components/core/Field.svelte";
  import {
    addDeferredUi,
    browserLocale,
    contentFormatters,
    i18nConfig,
    type Locale,
    t,
    toolFormatters,
    type UiStrings,
  } from "../../i18n";
  import { createFragmentSync, publishToolState } from "../../lib/url-state";
  import { example } from "./example";
  import Schedule from "./Schedule.svelte";
  import { COMPOUNDING, type Compounding, calculate, type Input, TIMINGS, validate } from "./logic";
  import {
    ANNOUNCE_MS,
    CURRENCIES,
    codec,
    DEBOUNCE_MS,
    type Draft,
    issueMessage,
    NEXT_STEP,
    SENSITIVE_KEYS,
    shareState,
    shownCurrency,
    toDraft,
    toInput,
  } from "./state";

  interface Props {
    locale?: Locale;
    /** The page locale's strings of this tool (`localeStrings`), on pages in another locale. */
    strings?: UiStrings;
    /**
     * Whose region picks the currency until the browser's is known (the server HTML and the first
     * render), on pages in another locale: `ar-SA` on Arabic pages, so they open in SAR as their
     * worked example does (as the loan calculator).
     */
    currencyLocale?: string | undefined;
  }

  let { locale = i18nConfig.defaultLocale, strings, currencyLocale = locale }: Props = $props();
  // An island on a page in another locale registers the strings its page passed it before any
  // part renders, so it hydrates in that language with no English fallback.
  untrack(() => strings && addDeferredUi(locale, strings));

  const SUMMARY = ["finalBalance", "totalContributions", "totalInterest"] as const;

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<Draft>(toDraft(codec.defaults));
  let committed = $state<Draft>(toDraft(codec.defaults));
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  /** The island's outer element, bound once mounted. */
  let root: HTMLDivElement;
  let edited = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");

  const input = $derived<Input>(toInput(committed));
  const issues = $derived(validate(input));
  const result = $derived(issues.length === 0 ? calculate(input) : null);
  const settled = $derived(JSON.stringify(draft) === JSON.stringify(committed));
  // On a page in another locale (the island got `strings`), values format in the page locale, not
  // the browser region: Western digits, "%" and "," grouping in Arabic whatever the region.
  // The currency shown still follows the region (shownCurrency).
  const formats = $derived(
    formatLocale === null
      ? contentFormatters(locale)
      : toolFormatters(strings ? locale : formatLocale),
  );
  const currency = $derived(shownCurrency(committed.currency, formatLocale ?? currencyLocale));
  const plain = $derived(formats.number());

  /** Same Intl options as the worked example, its currency replaced. */
  const summary = $derived(
    result &&
      Object.fromEntries(
        SUMMARY.map((key) => [
          key,
          formats.number({ ...example.formats?.[`result.${key}`], currency }).format(result[key]),
        ]),
      ),
  );

  /** Table cells: the summary's full currency format, never compact or scientific. */
  const money = $derived(formats.number({ ...example.formats?.["result.finalBalance"], currency }));

  const chartRows = $derived(
    result?.yearly.map((row) => {
      const year = plain.format(row.period);
      return {
        tick: year,
        label:
          row.months < 12
            ? t("ci.chart.partYear", { year, months: plain.format(row.months) }, locale)
            : year,
        values: [row.cumulativeContributions, row.cumulativeInterest] as const,
        total: row.endBalance,
      };
    }) ?? [],
  );

  const chartDescription = $derived.by(() => {
    const last = result?.yearly.at(-1);
    const label = chartRows.at(-1)?.label;
    if (!last || label === undefined) return "";
    return t(
      "ci.chart.description",
      {
        year: label,
        balance: money.format(last.endBalance),
        contributions: money.format(last.cumulativeContributions),
        interest: money.format(last.cumulativeInterest),
      },
      locale,
    );
  });

  /** Axis ticks: whole amounts; compact from 10,000; scientific beyond what compact can shorten. */
  function tickFormat({ step, top }: Ticks): (value: number) => string {
    const notation = top >= 1e15 ? "scientific" : top >= 1e4 ? "compact" : "standard";
    const digits =
      notation !== "standard" ? 1 : step >= 1 ? 0 : Math.min(20, Math.ceil(-Math.log10(step)) + 1);
    const format = formats.number({
      style: "currency",
      currency,
      notation,
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    });
    const zero = formats
      .number({ style: "currency", currency, maximumFractionDigits: 0, minimumFractionDigits: 0 })
      .format(0);
    // Scientific notation would print 0 as "$0E0".
    return (value) => (value === 0 ? zero : format.format(value));
  }

  const errors = $derived(
    new Map(issues.map((issue) => [issue.key, issueMessage(issue, locale, plain.format)])),
  );
  const error = (key: keyof Input): string | undefined => errors.get(key);

  const compoundingOptions = $derived(
    (Object.keys(COMPOUNDING) as Compounding[]).map((value) => ({
      value,
      label: t(`ci.compounding.${value}`, {}, locale),
    })),
  );
  const timingOptions = $derived(
    TIMINGS.map((value) => ({ value, label: t(`ci.timing.${value}`, {}, locale) })),
  );
  const currencyOptions = $derived.by(() => {
    const names = new Intl.DisplayNames(locale, { type: "currency" });
    return CURRENCIES.map((code) => ({
      value: code,
      label: t("ci.currency.option", { name: names.of(code) ?? code, code }, locale),
    }));
  });
  const selectedCurrency = $derived(shownCurrency(draft.currency, formatLocale ?? currencyLocale));

  function restore(hash: string): void {
    const { state, issues: decodeIssues } = codec.decode(hash);
    draft = toDraft(state);
    committed = toDraft(state);
    linkIssues = decodeIssues.length > 0;
  }

  function reset(): void {
    draft = toDraft(codec.defaults);
    committed = toDraft(codec.defaults);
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
      copyStatus = t("ci.linkCopied", {}, locale);
    } catch {
      copyStatus = t("ci.copyFailed", {}, locale);
    }
  }

  function changed(): void {
    edited = true;
    copyStatus = "";
  }

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    // After the deferred parts have hydrated, in a task of its own: the browser locale
    // and a shared link re-render every figure.
    const cancel = afterHydration(root, () => {
      formatLocale = browserLocale();
      onHash();
    });
    window.addEventListener("hashchange", onHash);
    return () => {
      cancel();
      window.removeEventListener("hashchange", onHash);
      sync.dispose();
    };
  });

  // Debounce: results follow the draft DEBOUNCE_MS after the last change. The first run usually
  // sees the draft the results already show; committing a copy of it would only run the engine
  // again and re-render every figure after hydration. It still commits when the draft
  // differs at mount: a value typed before the field hydrated, read back from it.
  let firstRun = true;
  $effect(() => {
    const next = $state.snapshot(draft) as Draft;
    if (firstRun) {
      firstRun = false;
      if (untrack(() => settled)) return;
    }
    const timer = setTimeout(() => {
      committed = next;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  // Fragment and next-step state, from valid input only: an invalid value is never shared.
  $effect(() => {
    if (formatLocale === null || !result) return;
    const state = shareState(input, committed.currency, formatLocale);
    sync.update(state);
    publishToolState({ nextStep: NEXT_STEP, sensitiveKeys: SENSITIVE_KEYS }, state);
  });

  // Screen readers hear the final balance once input has been quiet for ANNOUNCE_MS. Any change
  // cancels the pending announcement; invalid input clears it, so a stale value is never read.
  // A schedule download reuses this status for "Download started".
  // `result` decides validity and `summary` is read only once there is something to announce, so
  // the summary's formatters are not built while the island hydrates.
  $effect(() => {
    if (!result) {
      announcement = "";
      return;
    }
    if (!edited || !settled) return;
    const text = summary?.["finalBalance"];
    if (!text) return;
    const timer = setTimeout(() => {
      announcement = t("ci.announce", { value: text }, locale);
    }, ANNOUNCE_MS);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator" bind:this={root}>
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ci.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed}>
    <Deferred>
      <Deferred>
        <Field
          type="number"
          label={t("ci.initialDeposit", {}, locale)}
          error={error("initialDeposit")}
          required
          inputmode="decimal"
          min={0}
          step="any"
          bind:value={draft.initialDeposit}
        />
        <Field
          type="number"
          label={t("ci.monthlyContribution", {}, locale)}
          error={error("monthlyContribution")}
          required
          inputmode="decimal"
          min={0}
          step="any"
          bind:value={draft.monthlyContribution}
        />
        <Field
          type="number"
          label={t("ci.annualRate", {}, locale)}
          error={error("annualRate")}
          required
          inputmode="decimal"
          min={0}
          max={100}
          step="any"
          bind:value={draft.annualRate}
        />
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("ci.compounding", {}, locale)}
          options={compoundingOptions}
          error={error("compounding")}
          bind:value={draft.compounding}
        />
        <div class="length">
          <Field
            type="number"
            label={t("ci.years", {}, locale)}
            error={error("years")}
            required
            inputmode="numeric"
            min={1}
            max={100}
            step={1}
            bind:value={draft.years}
          />
          <Field
            type="number"
            label={t("ci.months", {}, locale)}
            error={error("months")}
            inputmode="numeric"
            min={0}
            max={11}
            step={1}
            bind:value={draft.months}
          />
        </div>
        <Field
          type="radio"
          label={t("ci.timing", {}, locale)}
          name={`${uid}-timing`}
          options={timingOptions}
          error={error("timing")}
          bind:value={draft.timing}
        />
      </Deferred>
      <Deferred>
        <Field
          type="number"
          label={t("ci.contributionIncrease", {}, locale)}
          hint={t("ci.contributionIncrease.hint", {}, locale)}
          error={error("contributionIncrease")}
          inputmode="decimal"
          min={0}
          max={100}
          step="any"
          bind:value={draft.contributionIncrease}
        />
        <Field
          type="select"
          label={t("ci.currency", {}, locale)}
          hint={t("ci.currency.hint", {}, locale)}
          options={currencyOptions}
          bind:value={
            () => selectedCurrency,
            (code) => {
              draft.currency = code as Draft["currency"];
            }
          }
        />
      </Deferred>
    </Deferred>
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("ci.results", {}, locale)}</h2>
    <!-- `summary` is truthy exactly when `result` is; testing `result` keeps its formatters out
         of the island's own hydration task. -->
    <Deferred>
      {#if result}
        <Deferred>
          {#if summary}
            <dl class="summary">
              <div class="item primary">
                <dt>{t("ci.finalBalance", {}, locale)}</dt>
                <dd class="figures" data-result="finalBalance">{summary["finalBalance"]}</dd>
              </div>
              <div class="item">
                <dt>{t("ci.totalContributions", {}, locale)}</dt>
                <dd class="figures" data-result="totalContributions">
                  {summary["totalContributions"]}
                </dd>
                <dd class="note">{t("ci.totalContributions.hint", {}, locale)}</dd>
              </div>
              <div class="item">
                <dt>{t("ci.totalInterest", {}, locale)}</dt>
                <dd class="figures" data-result="totalInterest">{summary["totalInterest"]}</dd>
              </div>
            </dl>
          {/if}
        </Deferred>
        <Deferred>
          <StackedBars
            title={t("ci.chart.title", {}, locale)}
            description={chartDescription}
            caption={t("ci.chart.caption", {}, locale)}
            series={[t("ci.chart.contributions", {}, locale), t("ci.chart.interest", {}, locale)]}
            categoryLabel={t("ci.chart.year", {}, locale)}
            totalLabel={t("ci.chart.balance", {}, locale)}
            tableToggle={t("ci.chart.table", {}, locale)}
            rows={chartRows}
            {tickFormat}
            formatValue={money.format}
          />
        </Deferred>
        <Deferred>
          <Schedule
            {result}
            {currency}
            {locale}
            formatValue={money.format}
            formatNumber={plain.format}
            ondownload={(file) => {
              announcement = t("ci.schedule.downloadStarted", { file }, locale);
            }}
          />
        </Deferred>
      {:else}
        <p class="invalid">{t("ci.invalid", {}, locale)}</p>
      {/if}
    </Deferred>
  </section>
  <p class="announcer" role="status" data-announcer>{announcement}</p>

  <Deferred>
    <div class="actions">
      <Button variant="secondary" icon={Copy} onclick={copyLink}
        >{t("ci.copyLink", {}, locale)}</Button
      >
      <Button variant="ghost" icon={RotateCcw} onclick={reset}>{t("ci.reset", {}, locale)}</Button>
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

    .length {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--space-4);
    }

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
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
        grid-template-columns: repeat(3, 1fr);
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
    .primary dd {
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
