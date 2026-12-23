<!--
  The VAT calculator's island: Add VAT or Remove VAT (reverse VAT), an amount, a
  country with its rate type from the tax rates dataset, or a custom rate with its currency. The page
  passes the default country's rows and source (island-data.ts), so the server render shows the
  worked example's result; the full dataset loads with loadTaxRates() after hydration, or on the
  first focus or press of the country selector if that comes first, with a loading and an error
  state. A country or rate type from a link that the dataset lacks is kept and reported, never
  swapped. Results follow DEBOUNCE_MS after the last change and are removed while any field is
  invalid; state lives in the fragment from valid input only; the headline is
  announced; the net amount and currency go to the next-step card; Copy link and Reset as on the
  other finance pages. Inputs, results and actions hydrate as deferred parts, and the link, browser
  locale and dataset wait for afterHydration.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { flushSync, onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Deferred from "../../components/core/Deferred.svelte";
  import { afterHydration } from "../../components/core/deferred-queue";
  import Field from "../../components/core/Field.svelte";
  import { loadTaxRates } from "../../data/tax-rates";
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
  import { type CurrencyCode, minorDigits } from "../../lib/finance/currency";
  import { MAX_AMOUNT, RATE_RULE } from "../../lib/finance/vat";
  import { createFragmentSync, publishToolState, type StateOf } from "../../lib/url-state";
  import { currencyOptions } from "../loan-calculator/loan-tool";
  import {
    ANNOUNCE_MS,
    CUSTOM,
    checkedDate,
    countryChoices,
    countryRows,
    customCurrency,
    DEBOUNCE_MS,
    decodeState,
    evaluate,
    type DatasetText,
    type FIELDS,
    modeOf,
    NEXT_STEP,
    rateChoices,
    selectedRow,
    shareState,
    taxInline,
    typeName,
    type VatDraft,
    type VatFormats,
    type VatRates,
    vatCodec,
    vatRates,
  } from "./vat-tool";

  interface Props {
    /** The default country's rows and their source, read on the server. */
    data: VatRates;
    locale?: Locale;
    /** The page locale's strings of this tool (`localeStrings`), on pages in another locale. */
    strings?: UiStrings;
    /** The translations of the dataset's English text, on pages in another locale. */
    text?: DatasetText;
  }

  let { data, locale = i18nConfig.defaultLocale, strings, text }: Props = $props();
  // An island on a page in another locale registers the strings its page passed it before any
  // string is read, so it renders and hydrates in the page's language.
  untrack(() => strings && addDeferredUi(locale, strings));

  const uid = $props.id();
  // The page's default country is the one whose rows it passed.
  const codec = vatCodec(untrack(() => data.rows[0]?.country ?? ""));
  const defaults = (): VatDraft => ({ ...codec.defaults }) as VatDraft;
  const sync = createFragmentSync(codec);

  let draft = $state<VatDraft>(defaults());
  let committed = $state<VatDraft>(defaults());
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  let root: HTMLDivElement;
  let edited = $state(false);
  let hydrated = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");
  let allCurrencies = $state(false);
  /** The dataset's VAT rows once loaded; until then the page's default-country rows. */
  let loadedRates = $state.raw<VatRates | null>(null);
  let loading = $state<"idle" | "loading" | "failed">("idle");

  const rates = $derived(loadedRates ?? data);
  const loaded = $derived(loadedRates !== null);
  const fallbackCurrency = $derived((data.rows[0]?.currency ?? "GBP") as CurrencyCode);
  // A translated page (one given its strings) keeps its own number format; English pages take
  // the browser's.
  const formats = $derived(
    formatLocale === null
      ? contentFormatters(locale)
      : toolFormatters(strings ? locale : formatLocale),
  );
  const plain = $derived(formats.number());
  // Percent units ("9.975" means 9.975 %), so "unit" and not "percent", which would print 997.5 %.
  const percentFormat = $derived(
    formats.number({ style: "unit", unit: "percent", maximumFractionDigits: 4 }),
  );
  const moneyFormats = new Map<string, Intl.NumberFormat>();
  function money(value: number, code: string): string {
    const key = `${formatLocale ?? locale}|${code}`;
    let format = moneyFormats.get(key);
    if (!format) {
      const digits = minorDigits(code);
      format = formats.number({
        style: "currency",
        currency: code,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      moneyFormats.set(key, format);
    }
    return format.format(value);
  }
  const format = $derived<VatFormats>({
    money,
    percent: (rate) => percentFormat.format(Number(rate)),
    number: plain.format,
  });

  const outcome = $derived(
    evaluate(committed, { locale, format, rates, loaded, fallbackCurrency }),
  );
  const errors = $derived(outcome.kind === "invalid" ? outcome.errors : new Map<string, string>());
  const primary = $derived(
    outcome.kind === "ok" ? outcome.items.find((item) => item.primary) : undefined,
  );

  // Fields follow the draft, so the rate list and currency change as the visitor chooses.
  const mode = $derived(modeOf(draft));
  const country = $derived(typeof draft["country"] === "string" ? draft["country"] : "");
  const custom = $derived(country === CUSTOM);
  const rows = $derived(countryRows(rates, country));
  const draftRow = $derived(selectedRow(rates, draft));
  const draftCurrency = $derived<CurrencyCode>(
    custom
      ? customCurrency(draft, fallbackCurrency)
      : ((draftRow?.currency ?? rows[0]?.currency ?? fallbackCurrency) as CurrencyCode),
  );
  const countryOptions = $derived(countryChoices(rates, country, loaded, locale));
  const rateOptions = $derived(
    rateChoices(
      rows,
      typeof draft["rateType"] === "string" ? draft["rateType"] : "",
      format.percent,
      loaded,
      locale,
    ),
  );
  const currencyChoiceOptions = $derived(currencyOptions(draftCurrency, allCurrencies, locale));

  // The source line follows the results: the committed row.
  const resultRow = $derived(selectedRow(rates, committed));
  const resultSource = $derived(resultRow ? rates.sources[resultRow.source] : undefined);
  const resultCustom = $derived(committed["country"] === CUSTOM);

  // Before the browser handles the focus or press, so the list it opens is complete.
  function listAllCurrencies(): void {
    if (allCurrencies) return;
    allCurrencies = true;
    flushSync();
  }

  function load(): void {
    if (loadedRates !== null || loading === "loading") return;
    loading = "loading";
    loadTaxRates().then(
      (dataset) => {
        loadedRates = vatRates(dataset, undefined, text);
        loading = "idle";
      },
      () => {
        loading = "failed";
      },
    );
  }

  function restore(hash: string): void {
    const { state, replaced } = decodeState(hash, codec);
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

  /** A new country keeps the rate type when it has it, else its standard rate. */
  function chooseCountry(code: string): void {
    if (code === CUSTOM) {
      // The custom rate starts from the rate and currency shown, so switching changes nothing yet.
      if (draftRow) draft["rate"] = Number(draftRow.rate);
      draft["currency"] = draftCurrency;
    } else {
      const next = countryRows(rates, code);
      if (!next.some((row) => row.rateType === draft["rateType"]))
        draft["rateType"] = next[0]?.rateType ?? "standard";
    }
    draft["country"] = code;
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
    const next = $state.snapshot(draft) as VatDraft;
    if (firstRun) {
      firstRun = false;
      if (untrack(() => JSON.stringify(next) === JSON.stringify(committed))) return;
    }
    const timer = setTimeout(() => {
      committed = next;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  // Fragment, from valid input only: an invalid value is never shared.
  $effect(() => {
    if (formatLocale === null || outcome.kind !== "ok") return;
    sync.update(shareState(committed) as StateOf<typeof FIELDS>);
  });

  // The next-step card's link carries the net amount and its currency.
  $effect(() => {
    publishToolState(
      { nextStep: NEXT_STEP, sensitiveKeys: [] },
      outcome.kind === "ok" ? { net: outcome.net, currency: outcome.currency } : {},
    );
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
    const settled = JSON.stringify(draft) === JSON.stringify(committed);
    if (!edited || !settled) return;
    const timer = setTimeout(() => {
      announcement = t("ln.announce", { label, value }, locale);
    }, ANNOUNCE_MS);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator" bind:this={root}>
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <!-- Each field, the results and the actions hydrate as parts of their own. -->
  <div class="inputs" oninput={changed} onchange={changed}>
    <Deferred>
      <Deferred>
        <Field
          type="radio"
          class="mode"
          segmented
          label={t("vt.mode", {}, locale)}
          options={[
            { value: "add", label: t("vt.mode.add", {}, locale) },
            { value: "remove", label: t("vt.mode.remove", {}, locale) },
          ]}
          bind:value={
            () => mode,
            (value) => {
              draft["mode"] = value;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="number"
          label={t(mode === "add" ? "vt.amount.add" : "vt.amount.remove", {}, locale)}
          hint={t(mode === "add" ? "vt.amount.add.hint" : "vt.amount.remove.hint", {}, locale)}
          error={errors.get("amount")}
          required
          inputmode="decimal"
          min={0}
          max={MAX_AMOUNT}
          step="any"
          bind:value={
            () => (typeof draft["amount"] === "number" ? draft["amount"] : null),
            (value) => {
              draft["amount"] = value ?? null;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("vt.country", {}, locale)}
          hint={custom
            ? t("vt.country.customHint", {}, locale)
            : rows[0]
              ? t("vt.country.hint", { tax: rows[0].taxName }, locale)
              : undefined}
          error={errors.get("country")}
          options={countryOptions}
          onfocus={load}
          onpointerdown={load}
          bind:value={() => country, chooseCountry}
        />
      </Deferred>
      <Deferred>
        {#if custom}
          <div class="pair">
            <Field
              type="number"
              label={t("vt.rate", {}, locale)}
              hint={t("vt.rate.hint", {}, locale)}
              error={errors.get("rate")}
              required
              inputmode="decimal"
              min={RATE_RULE.min}
              max={RATE_RULE.max}
              step="any"
              bind:value={
                () => (typeof draft["rate"] === "number" ? draft["rate"] : null),
                (value) => {
                  draft["rate"] = value ?? null;
                }
              }
            />
            <Field
              type="select"
              label={t("ln.currency", {}, locale)}
              hint={t("vt.currency.hint", {}, locale)}
              options={currencyChoiceOptions}
              onfocus={listAllCurrencies}
              onpointerdown={listAllCurrencies}
              bind:value={
                () => draftCurrency,
                (code) => {
                  draft["currency"] = code;
                }
              }
            />
          </div>
        {:else}
          <Field
            type="select"
            label={t("vt.rateType", {}, locale)}
            hint={draftRow?.label}
            error={errors.get("rateType")}
            options={rateOptions}
            bind:value={
              () => (typeof draft["rateType"] === "string" ? draft["rateType"] : ""),
              (value) => {
                draft["rateType"] = value;
              }
            }
          />
        {/if}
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
            </div>
          {/each}
        </dl>
      {:else if outcome.kind === "pending"}
        <p class="invalid" role="status" data-result="status">
          {t(loading === "failed" ? "vt.loadError" : "vt.loading", {}, locale)}
        </p>
      {:else}
        <p class="invalid">{t("ln.invalid", {}, locale)}</p>
      {/if}
      {#if resultCustom}
        <p class="note" data-result="source">{t("vt.custom", {}, locale)}</p>
      {:else if resultRow && resultSource}
        <div class="note source" data-result="source">
          <p>
            {t(
              "vt.source.rate",
              {
                taxName: resultRow.taxName,
                type: typeName(resultRow.rateType, locale).toLowerCase(),
                rate: format.percent(resultRow.rate),
              },
              locale,
            )}
            {t("vt.source", { authority: resultSource.authority }, locale)}
            <a href={resultSource.url}>{resultSource.title}</a>.
            <span data-result="checked"
              >{t("vt.checked", { date: checkedDate(resultRow.checked, locale) }, locale)}</span
            >
          </p>
          {#if resultRow.crossChecked}
            <p data-result="crosscheck">{t("vt.crossCheck", {}, locale)}</p>
          {/if}
        </div>
      {/if}
      {#if outcome.kind === "ok"}
        <p class="note" data-result="rounding">
          {t("vt.rounding", { tax: taxInline(resultRow?.taxName, locale) }, locale)}
        </p>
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

    .pair {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
    }

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
      }

      /* The mode spans the row above the amount and the country. */
      .inputs :global(.mode) {
        grid-column: 1 / -1;
      }

      .pair {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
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

    .source {
      display: grid;
      gap: var(--space-1);
    }

    .source a {
      color: inherit;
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
