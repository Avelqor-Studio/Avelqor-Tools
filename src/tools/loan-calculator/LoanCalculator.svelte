<!--
  Loan calculator island. Fields hold the draft; results follow
  DEBOUNCE_MS after the last change and are removed while any field is invalid. State lives in
  the fragment (replaceState only), from valid input only. The server render and
  the first client render format in the page locale and the engine's default currency, as the
  worked example does; after mount the browser locale, its currency and today's date take over
 : until then an empty first payment date has no date to show, so dates read "–".
  The YMYL notice is ToolLayout's, not the island's.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { flushSync, onMount, untrack } from "svelte";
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
  import {
    calculateLoan,
    isLoanDate,
    minorDigits,
    onePeriodAfter,
    validateLoan,
  } from "../../lib/finance";
  import { createFragmentSync } from "../../lib/url-state";
  import { currencyOptions, localToday } from "./loan-tool";
  import Schedule from "./Schedule.svelte";
  import {
    ANNOUNCE_MS,
    codec,
    DEBOUNCE_MS,
    type Draft,
    FREQUENCIES,
    issueField,
    issueMessage,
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
     * worked example does, not in the EGP that a bare `ar` stands for.
     */
    currencyLocale?: string;
  }

  let { locale = i18nConfig.defaultLocale, strings, currencyLocale = locale }: Props = $props();
  // An island on a page in another locale registers the strings its page passed it before any
  // part renders, so it hydrates in that language with no English fallback.
  untrack(() => strings && addDeferredUi(locale, strings));

  /** Any real date: what the engine gets until today is known, when no date is shown. */
  const UNKNOWN_DAY = "2000-01-01";

  const uid = $props.id();
  const sync = createFragmentSync(codec);

  let draft = $state<Draft>(toDraft(codec.defaults));
  let committed = $state<Draft>(toDraft(codec.defaults));
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  /** Today as `YYYY-MM-DD` in the visitor's time zone, once mounted. */
  let today = $state<string | null>(null);
  /** The island's outer element, bound once mounted. */
  let root: HTMLDivElement;
  let edited = $state(false);
  /** True once the deferred parts and the after-hydration step have run (deferred-queue.ts). */
  let hydrated = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");

  const currency = $derived(shownCurrency(committed.currency, formatLocale ?? currencyLocale));
  const datesKnown = $derived(committed.firstPaymentDate !== "" || today !== null);
  const startDate = $derived(
    committed.firstPaymentDate !== ""
      ? committed.firstPaymentDate
      : today === null
        ? UNKNOWN_DAY
        : onePeriodAfter(today, committed.frequency),
  );
  const input = $derived(toInput(committed, currency, startDate));
  const issues = $derived(validateLoan(input));
  const result = $derived(issues.length === 0 ? calculateLoan(input) : null);
  const settled = $derived(JSON.stringify(draft) === JSON.stringify(committed));
  // On a page in another locale (the island got `strings`), values format in the page locale, not
  // the browser region: Western digits, "%" and "," grouping in Arabic whatever the region.
  // The currency shown still follows the region (shownCurrency).
  const formats = $derived(
    formatLocale === null
      ? contentFormatters(locale)
      : toolFormatters(strings ? locale : formatLocale),
  );
  const plain = $derived(formats.number());
  const digits = $derived(minorDigits(currency));
  /** Amounts in the currency's minor unit, as the engine rounds them. */
  const money = $derived(
    formats.number({
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }),
  );
  // English keeps "medium" (Nov 24, 2031). `ar` writes "medium" in digits only (24/11/2031), so on
  // a page in another locale (the island got `strings`) dates are "long": 24 نوفمبر 2031.
  const dateFormat = $derived(
    formats.date({ dateStyle: strings ? "long" : "medium", timeZone: "UTC" }),
  );
  const formatDate = (iso: string): string => dateFormat.format(new Date(`${iso}T00:00:00Z`));

  const paymentLabel = $derived(t(`ln.payment.${committed.frequency}`, {}, locale));
  const hasExtra = $derived(input.extraPayment > 0);

  const errors = $derived(
    new Map(issues.map((issue) => [issueField(issue), issueMessage(issue, locale, plain.format)])),
  );
  const error = (key: keyof Draft): string | undefined => errors.get(key);

  const frequencyOptions = $derived(
    FREQUENCIES.map((value) => ({ value, label: t(`ln.frequency.${value}`, {}, locale) })),
  );
  const selectedCurrency = $derived(shownCurrency(draft.currency, formatLocale ?? currencyLocale));
  /** Every currency once the visitor first uses the selector; until then only the shown one. */
  let allCurrencies = $state(false);
  const currencyChoiceOptions = $derived(currencyOptions(selectedCurrency, allCurrencies, locale));

  // Before the browser handles the focus or press, so the list it opens is complete.
  function listAllCurrencies(): void {
    if (allCurrencies) return;
    allCurrencies = true;
    flushSync();
  }

  function restore(hash: string): void {
    const { state, issues: decodeIssues } = codec.decode(hash);
    const badDate = state.firstPaymentDate !== "" && !isLoanDate(state.firstPaymentDate);
    const next = toDraft(badDate ? { ...state, firstPaymentDate: "" } : state);
    draft = next;
    committed = { ...next };
    linkIssues = badDate || decodeIssues.length > 0;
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
      copyStatus = t("ln.linkCopied", {}, locale);
    } catch {
      copyStatus = t("ln.copyFailed", {}, locale);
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
    // After the deferred parts have hydrated, each in a task of its own: a shared link
    // with the browser locale, then today's date; each re-renders every figure and the schedule.
    const cancelLocale = afterHydration(root, () => {
      onHash();
      formatLocale = browserLocale();
    });
    const cancelToday = afterHydration(root, () => {
      today = localToday();
      hydrated = true;
    });
    window.addEventListener("hashchange", onHash);
    return () => {
      cancelLocale();
      cancelToday();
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

  // Fragment, from valid input only: an invalid value is never shared.
  $effect(() => {
    if (formatLocale === null || !result) return;
    sync.update(shareState(committed, formatLocale));
  });

  // Screen readers hear the payment once input has been quiet for ANNOUNCE_MS. Any change
  // cancels the pending announcement; invalid input clears it, so a stale value is never read.
  // A schedule download reuses this status for "Download started".
  // Until the island has hydrated there is nothing to announce or clear; the wait keeps the
  // engine and its formatters out of the island's own hydration task.
  $effect(() => {
    if (!hydrated) return;
    if (!result) {
      announcement = "";
      return;
    }
    const text = money.format(result.payment);
    if (!edited || !settled) return;
    const timer = setTimeout(() => {
      announcement = t("ln.announce", { label: paymentLabel, value: text }, locale);
    }, ANNOUNCE_MS);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator" bind:this={root}>
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <!-- The fields, the results and the actions hydrate as parts of their own. -->
  <div class="inputs" oninput={changed}>
    <Deferred>
      <Deferred>
        <Field
          type="number"
          label={t("ln.amount", {}, locale)}
          error={error("principal")}
          required
          inputmode="decimal"
          min={0}
          step="any"
          bind:value={draft.principal}
        />
        <Field
          type="number"
          label={t("ln.annualRate", {}, locale)}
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
        <div class="length">
          <Field
            type="number"
            label={t("ln.years", {}, locale)}
            error={error("years")}
            inputmode="numeric"
            min={0}
            max={100}
            step={1}
            bind:value={draft.years}
          />
          <Field
            type="number"
            label={t("ln.months", {}, locale)}
            error={error("months")}
            inputmode="numeric"
            min={0}
            max={11}
            step={1}
            bind:value={draft.months}
          />
        </div>
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("ln.frequency", {}, locale)}
          options={frequencyOptions}
          error={error("frequency")}
          bind:value={draft.frequency}
        />
        <Field
          type="number"
          label={t("ln.extra", {}, locale)}
          hint={t("ln.extra.hint", {}, locale)}
          error={error("extraPayment")}
          inputmode="decimal"
          min={0}
          step="any"
          bind:value={draft.extraPayment}
        />
      </Deferred>
      <Deferred>
        <Field
          type="text"
          label={t("ln.firstDate", {}, locale)}
          hint={t("ln.firstDate.hint", {}, locale)}
          error={error("firstPaymentDate")}
          inputmode="numeric"
          placeholder="YYYY-MM-DD"
          maxlength={10}
          autocomplete="off"
          bind:value={draft.firstPaymentDate}
        />
        <Field
          type="select"
          label={t("ln.currency", {}, locale)}
          hint={t("ln.currency.hint", {}, locale)}
          options={currencyChoiceOptions}
          onfocus={listAllCurrencies}
          onpointerdown={listAllCurrencies}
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
    <h2 id={`${uid}-results`}>{t("ln.results", {}, locale)}</h2>
    <Deferred>
      {#if result}
        <Deferred>
          <dl class="summary">
            <div class="item primary">
              <dt>{paymentLabel}</dt>
              <dd class="figures" data-result="payment">{money.format(result.payment)}</dd>
              {#if hasExtra}
                <dd class="note">
                  {t("ln.payment.extra", { extra: money.format(input.extraPayment) }, locale)}
                </dd>
              {/if}
            </div>
            <div class="item">
              <dt>{t("ln.totalInterest", {}, locale)}</dt>
              <dd class="figures" data-result="totalInterest">
                {money.format(result.totalInterest)}
              </dd>
            </div>
            <div class="item">
              <dt>{t("ln.totalPaid", {}, locale)}</dt>
              <dd class="figures" data-result="totalPaid">{money.format(result.totalPaid)}</dd>
              <dd class="note">{t("ln.totalPaid.hint", {}, locale)}</dd>
            </div>
            <div class="item">
              <dt>{t("ln.payoffDate", {}, locale)}</dt>
              <dd class="figures" data-result="payoffDate">
                {datesKnown ? formatDate(result.payoffDate) : "–"}
              </dd>
            </div>
            <div class="item">
              <dt>{t("ln.payments", {}, locale)}</dt>
              <dd class="figures" data-result="periods">{plain.format(result.periods)}</dd>
            </div>
            {#if hasExtra}
              <div class="item">
                <dt>{t("ln.interestSaved", {}, locale)}</dt>
                <dd class="figures" data-result="interestSaved">
                  {money.format(result.interestSaved)}
                </dd>
                <dd class="note">{t("ln.savedNote", {}, locale)}</dd>
              </div>
              <div class="item">
                <dt>{t("ln.paymentsSaved", {}, locale)}</dt>
                <dd class="figures" data-result="periodsSaved">
                  {plain.format(result.periodsSaved)}
                </dd>
              </div>
            {/if}
          </dl>
        </Deferred>
        <Deferred>
          <Schedule
            {result}
            frequency={committed.frequency}
            {currency}
            {locale}
            formatValue={money.format}
            formatNumber={plain.format}
            formatDate={datesKnown ? formatDate : null}
            ondownload={(file) => {
              announcement = t("ln.schedule.downloadStarted", { file }, locale);
            }}
          />
        </Deferred>
      {:else}
        <p class="invalid">{t("ln.invalid", {}, locale)}</p>
      {/if}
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
