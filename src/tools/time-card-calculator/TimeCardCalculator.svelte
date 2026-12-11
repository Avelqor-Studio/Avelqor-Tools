<!--
  The time card calculator's island: seven days of clock times and unpaid breaks, the overtime rule,
  the hourly rate and the currency (timecard-tool.ts), results that follow DEBOUNCE_MS after the
  last change and are removed while any field is invalid, an hours-by-day table, state in the
  fragment from valid input only, the screen-reader announcement, Copy link and Reset. As in the
  amounts shell (../break-even-calculator/AmountsTool.svelte), inputs, results and actions hydrate
  as deferred parts, and the shared link and browser locale wait for afterHydration. The page
  notice is ToolLayout's.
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
    type UiKey,
  } from "../../i18n";
  import { minorDigits } from "../../lib/finance/currency";
  import { ROUNDING_STEPS } from "../../lib/time/timecard";
  import { createFragmentSync, type Fields, type StateOf } from "../../lib/url-state";
  import { currencyOptions, shareState, shownCurrency } from "../loan-calculator/loan-tool";
  import {
    ANNOUNCE_MS,
    clockValue,
    codec,
    DAY_INDEXES,
    DEBOUNCE_MS,
    numberValue,
    readFragment,
    type TimeCardDraft,
    type TimeCardFormats,
    timeCardEvaluator,
  } from "./timecard-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const defaults = (): TimeCardDraft => ({ ...codec.defaults }) as TimeCardDraft;
  const sync = createFragmentSync(codec);
  const evaluate = timeCardEvaluator();

  let draft = $state<TimeCardDraft>(defaults());
  let committed = $state<TimeCardDraft>(defaults());
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  let root: HTMLDivElement;
  let edited = $state(false);
  let hydrated = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");

  const currency = $derived(shownCurrency(committed["currency"], formatLocale ?? locale));
  const settled = $derived(JSON.stringify(draft) === JSON.stringify(committed));
  const formats = $derived(
    formatLocale === null ? contentFormatters(locale) : toolFormatters(formatLocale),
  );
  const digits = $derived(minorDigits(currency));
  const format = $derived<TimeCardFormats>({
    money: formats.number({
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format,
    number: formats.number().format,
    hours: formats.number({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format,
  });
  const outcome = $derived(evaluate(committed, { currency, locale, format }));
  const errors = $derived(outcome.ok ? new Map<string, string>() : outcome.errors);
  const primary = $derived(outcome.ok ? outcome.items.find((item) => item.primary) : undefined);

  const selectedCurrency = $derived(shownCurrency(draft["currency"], formatLocale ?? locale));
  let allCurrencies = $state(false);
  const currencyChoiceOptions = $derived(currencyOptions(selectedCurrency, allCurrencies, locale));
  const roundingOptions = ROUNDING_STEPS.map((step) => ({
    value: String(step),
    label: t(`tc.rounding.${step}` as UiKey, {}, locale),
  }));

  // Before the browser handles the focus or press, so the list it opens is complete.
  function listAllCurrencies(): void {
    if (allCurrencies) return;
    allCurrencies = true;
    flushSync();
  }

  function restore(hash: string): void {
    const { state, invalid } = readFragment(hash);
    draft = state;
    committed = { ...state };
    linkIssues = invalid;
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

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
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
    const next = $state.snapshot(draft) as TimeCardDraft;
    if (firstRun) {
      firstRun = false;
      if (untrack(() => settled)) return;
    }
    const timer = setTimeout(() => {
      committed = next;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  // Fragment, from valid input only: an invalid value is never shared. Empty breaks are 0.
  $effect(() => {
    if (formatLocale === null || !outcome.ok) return;
    const state = shareState(committed, codec.defaults, formatLocale);
    for (const day of DAY_INDEXES) {
      state[`start${day}`] = clockValue(committed[`start${day}`]);
      state[`end${day}`] = clockValue(committed[`end${day}`]);
    }
    sync.update(state as StateOf<Fields>);
  });

  // Screen readers hear the total once input has been quiet for ANNOUNCE_MS. Any change cancels
  // the pending announcement; invalid input clears it, so a stale value is never read.
  $effect(() => {
    if (!hydrated) return;
    if (!primary) {
      announcement = "";
      return;
    }
    const figure = t("ln.announce", { label: primary.label, value: primary.value }, locale);
    if (!edited || !settled) return;
    const timer = setTimeout(() => {
      announcement = figure;
    }, ANNOUNCE_MS);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator" bind:this={root}>
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs" oninput={changed} onchange={changed}>
    <fieldset class="group" aria-describedby={`${uid}-days-hint`}>
      <legend>{t("tc.days", {}, locale)}</legend>
      <p class="group-hint" id={`${uid}-days-hint`}>{t("tc.days.hint", {}, locale)}</p>
      <Deferred>
        {#each DAY_INDEXES as day (day)}
          <Deferred>
            <fieldset class="day">
              <legend>{t(`tc.day.${day}` as UiKey, {}, locale)}</legend>
              <Field
                type="time"
                label={t("tc.start", {}, locale)}
                error={errors.get(`start${day}`)}
                bind:value={
                  () => clockValue(draft[`start${day}`]),
                  (value) => {
                    draft[`start${day}`] = value ?? "";
                  }
                }
              />
              <Field
                type="time"
                label={t("tc.end", {}, locale)}
                error={errors.get(`end${day}`)}
                bind:value={
                  () => clockValue(draft[`end${day}`]),
                  (value) => {
                    draft[`end${day}`] = value ?? "";
                  }
                }
              />
              <Field
                type="number"
                label={t("tc.break", {}, locale)}
                error={errors.get(`break${day}`)}
                inputmode="numeric"
                min={0}
                max={720}
                step="1"
                bind:value={
                  () => numberValue(draft[`break${day}`]),
                  (value) => {
                    draft[`break${day}`] = value ?? null;
                  }
                }
              />
            </fieldset>
          </Deferred>
        {/each}
      </Deferred>
    </fieldset>

    <fieldset class="group">
      <legend>{t("tc.pay", {}, locale)}</legend>
      <Deferred>
        <div class="pay">
          <Field
            type="number"
            label={t("tc.rate", {}, locale)}
            hint={t("tc.rate.hint", {}, locale)}
            error={errors.get("rate")}
            inputmode="decimal"
            min={0}
            step="any"
            bind:value={
              () => numberValue(draft["rate"]),
              (value) => {
                draft["rate"] = value ?? null;
              }
            }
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
                draft["currency"] = code;
              }
            }
          />
          <Field
            type="number"
            label={t("tc.threshold", {}, locale)}
            hint={t("tc.threshold.hint", {}, locale)}
            error={errors.get("threshold")}
            required
            inputmode="decimal"
            min={0}
            max={168}
            step="any"
            bind:value={
              () => numberValue(draft["threshold"]),
              (value) => {
                draft["threshold"] = value ?? null;
              }
            }
          />
          <Field
            type="number"
            label={t("tc.multiplier", {}, locale)}
            hint={t("tc.multiplier.hint", {}, locale)}
            error={errors.get("multiplier")}
            required
            inputmode="decimal"
            min={1}
            max={3}
            step="any"
            bind:value={
              () => numberValue(draft["multiplier"]),
              (value) => {
                draft["multiplier"] = value ?? null;
              }
            }
          />
          <Field
            type="select"
            label={t("tc.rounding", {}, locale)}
            hint={t("tc.rounding.hint", {}, locale)}
            error={errors.get("rounding")}
            options={roundingOptions}
            bind:value={
              () => String(draft["rounding"] ?? "0"),
              (value) => {
                draft["rounding"] = value;
              }
            }
          />
        </div>
      </Deferred>
    </fieldset>
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("ln.results", {}, locale)}</h2>
    <Deferred>
      {#if outcome.ok}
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
        <table class="days-table">
          <caption>{t("tc.table", {}, locale)}</caption>
          <thead>
            <tr>
              <th scope="col">{t("tc.table.day", {}, locale)}</th>
              <th scope="col">{t("tc.table.hours", {}, locale)}</th>
              <th scope="col">{t("tc.table.decimal", {}, locale)}</th>
            </tr>
          </thead>
          <tbody>
            {#each outcome.rows as row (row.day)}
              <tr data-day={row.day}>
                <th scope="row">{row.label}</th>
                <td>{row.hours}</td>
                <td>{row.decimal}</td>
              </tr>
            {/each}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t("tc.table.total", {}, locale)}</th>
              <td>{outcome.total.hours}</td>
              <td>{outcome.total.decimal}</td>
            </tr>
          </tfoot>
        </table>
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
      gap: var(--space-6);
    }

    fieldset {
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .group {
      display: grid;
      gap: var(--space-4);
    }

    .group > legend {
      margin-block-end: var(--space-2);
      font-size: var(--font-size-lg);
      font-weight: var(--font-weight-bold);
    }

    .group-hint {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .day {
      display: grid;
      gap: var(--space-3);
      padding-block-end: var(--space-4);
      border-block-end: 1px solid var(--hairline);
    }

    .day > legend {
      margin-block-end: var(--space-2);
      font-weight: var(--font-weight-medium);
    }

    .pay {
      display: grid;
      gap: var(--space-4);
    }

    @container (min-inline-size: 36rem) {
      .day {
        grid-template-columns: 1fr 1fr 1fr;
        column-gap: var(--space-4);
        align-items: start;
      }

      .pay {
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

    .primary .figures {
      font-weight: var(--font-weight-extrabold);
    }

    .days-table {
      inline-size: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }

    caption {
      margin-block-end: var(--space-2);
      font-weight: var(--font-weight-medium);
      text-align: start;
    }

    th,
    td {
      padding-block: var(--space-2);
      padding-inline: 0 var(--space-3);
      border-block-end: 1px solid var(--hairline);
      text-align: start;
    }

    tbody th,
    tfoot th {
      font-weight: var(--font-weight-regular);
    }

    tfoot th,
    tfoot td {
      font-weight: var(--font-weight-bold);
      border-block-end: 0;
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
