<!--
  The island shell of the profit margin and markup pages: the page's fields and results
  from its config (pricing-tool.ts), with what the growth shell does around them, minus the year
  table: the currency selector (every ISO 4217 code from its first focus or press, only the shown
  one before), results that follow DEBOUNCE_MS after the last change and are removed while any
  field is invalid, state in the fragment from valid input only, the screen-reader
  announcement, Copy link and Reset. Inputs, results and actions hydrate as deferred parts, and the
  shared link and browser locale wait for afterHydration. The server render and the
  first client render use the page locale and its currency; after mount the browser locale and its
  currency take over. The YMYL notice is ToolLayout's.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { flushSync, onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Deferred from "../../components/core/Deferred.svelte";
  import { afterHydration } from "../../components/core/deferred-queue";
  import Field from "../../components/core/Field.svelte";
  import {
    browserLocale,
    contentFormatters,
    i18nConfig,
    type Locale,
    t,
    toolFormatters,
  } from "../../i18n";
  import { minorDigits } from "../../lib/finance/currency";
  import { createFragmentSync, type Fields, type StateOf } from "../../lib/url-state";
  import { currencyOptions, shareState, shownCurrency } from "../loan-calculator/loan-tool";
  import {
    ANNOUNCE_MS,
    DEBOUNCE_MS,
    numberValue,
    type PricingDraft,
    type PricingFormats,
    type PricingToolConfig,
  } from "./pricing-tool";

  interface Props {
    config: PricingToolConfig;
    locale?: Locale;
    /**
     * Whose region picks the currency until the browser's is known (the server HTML and the first
     * render), on pages in another locale: `ar-SA` on Arabic pages, so they open in SAR as their
     * worked examples do (as the loan calculator).
     */
    currencyLocale?: string | undefined;
  }

  let { config, locale = i18nConfig.defaultLocale, currencyLocale = locale }: Props = $props();

  const uid = $props.id();
  // The config is fixed for the page; these read it once.
  const defaults = (): PricingDraft => ({ ...config.codec.defaults }) as PricingDraft;
  const makeSync = () => createFragmentSync(config.codec);
  const sync = makeSync();

  let draft = $state<PricingDraft>(defaults());
  let committed = $state<PricingDraft>(defaults());
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  /** The island's outer element, bound once mounted. */
  let root: HTMLDivElement;
  let edited = $state(false);
  /** True once the deferred parts and the after-hydration step have run (deferred-queue.ts). */
  let hydrated = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");

  const currency = $derived(shownCurrency(committed["currency"], formatLocale ?? currencyLocale));
  const settled = $derived(JSON.stringify(draft) === JSON.stringify(committed));
  // On a page in another locale, values format in the page locale, not the browser region: Western
  // digits, "%" and "," grouping in Arabic whatever the region. The currency
  // shown still follows the region (shownCurrency).
  const formats = $derived(
    formatLocale === null
      ? contentFormatters(locale)
      : toolFormatters(locale === i18nConfig.defaultLocale ? formatLocale : locale),
  );
  const plain = $derived(formats.number());
  const digits = $derived(minorDigits(currency));
  /** Amounts in the currency's minor unit. */
  const money = $derived(
    formats.number({
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }),
  );
  // Percent units (40 means 40 %), so "unit" and not "percent", which would print 4,000 %. Up to
  // 3 decimals, as the input takes; pricing-tool.ts keeps a value inside ±100 % off ±100 %.
  const percent = $derived(
    formats.number({ style: "unit", unit: "percent", maximumFractionDigits: 3 }),
  );
  const format = $derived<PricingFormats>({
    money: money.format,
    percent: percent.format,
    number: plain.format,
  });
  const outcome = $derived(config.evaluate(committed, { currency, locale, format }));
  const errors = $derived(outcome.ok ? new Map<string, string>() : outcome.errors);
  const primary = $derived(outcome.ok ? outcome.items.find((item) => item.primary) : undefined);
  const fields = $derived(
    config.fields.filter((spec) => spec.kind === "radio" || spec.shown(draft)),
  );

  const selectedCurrency = $derived(
    shownCurrency(draft["currency"], formatLocale ?? currencyLocale),
  );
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
    const { state, issues } = config.codec.decode(hash);
    draft = { ...state } as PricingDraft;
    committed = { ...state } as PricingDraft;
    linkIssues = issues.length > 0;
  }

  function reset(): void {
    draft = defaults();
    committed = defaults();
    linkIssues = false;
    copyStatus = "";
    announcement = "";
    sync.update(config.codec.defaults);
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
    // After the deferred parts have hydrated, in a task of its own.
    const cancel = afterHydration(root, () => {
      onHash();
      formatLocale = browserLocale();
      hydrated = true;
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
    const next = $state.snapshot(draft) as PricingDraft;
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
    if (formatLocale === null || !outcome.ok) return;
    const state = shareState(committed, config.codec.defaults, formatLocale);
    sync.update(state as StateOf<Fields>);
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

<div class="calculator" bind:this={root}>
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <!-- Each field, the results and the actions hydrate as parts of their own. -->
  <div class="inputs" oninput={changed}>
    <Deferred>
      {#each fields as spec (spec.key)}
        <Deferred>
          {#if spec.kind === "number"}
            <Field
              type="number"
              label={t(spec.label, {}, locale)}
              hint={t(spec.hint, {}, locale)}
              error={errors.get(spec.key)}
              required
              inputmode={spec.inputmode}
              min={spec.min}
              max={spec.max}
              step="any"
              bind:value={
                () => numberValue(draft[spec.key]),
                (value) => {
                  draft[spec.key] = value ?? null;
                }
              }
            />
          {:else}
            <Field
              type="radio"
              class="mode"
              label={t(spec.label, {}, locale)}
              error={errors.get(spec.key)}
              name={`${uid}-${spec.key}`}
              options={spec.options.map(({ value, label }) => ({
                value,
                label: t(label, {}, locale),
              }))}
              bind:value={
                () => String(draft[spec.key]),
                (value) => {
                  draft[spec.key] = value;
                }
              }
            />
          {/if}
        </Deferred>
      {/each}
      <Deferred>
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
              draft["currency"] = code;
            }
          }
        />
      </Deferred>
    </Deferred>
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("ln.results", {}, locale)}</h2>
    <Deferred>
      {#if outcome.ok}
        {#if outcome.message}
          <p class="message" data-result="message">{outcome.message}</p>
        {/if}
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

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
      }

      /* The mode choice spans the row, so the two amounts and the currency line up below it. */
      .inputs :global(.mode) {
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
