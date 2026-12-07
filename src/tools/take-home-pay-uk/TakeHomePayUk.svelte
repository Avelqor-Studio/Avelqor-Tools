<!--
  The UK take-home pay calculator's island: gross pay a year, month or week, where you live
  (England or Northern Ireland, Scotland, Wales), an optional student loan plan and Postgraduate
  Loan, and an optional pension contribution taken before tax (net pay) or after tax (relief at
  source). Always in pounds. The page passes the defaults' result, the tax year and the sources
  (island-data.ts), so the server render shows the worked example's figures and where they come
  from; the model and its rules load with loadUkTakeHome() after hydration, or on the first edit if
  that comes first, with a loading and an error state. Results follow DEBOUNCE_MS after the last
  change and are removed while any field is invalid; state lives in the fragment from valid input
  only; the headline is announced; Copy link and Reset as on the other finance pages. Inputs,
  results and actions hydrate as deferred parts, and the link, browser locale and model wait for
  afterHydration.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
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
  import { loadUkTakeHome, type UkCalculate } from "../../lib/payroll/load";
  import {
    MAX_PAY,
    PAY_PERIODS,
    PENSION_METHODS,
    STUDENT_LOANS,
    UK_REGIONS,
  } from "../../lib/payroll/uk-input";
  import { createFragmentSync, publishToolState, type StateOf } from "../../lib/url-state";
  import {
    ANNOUNCE_MS,
    codec,
    DEBOUNCE_MS,
    decodeState,
    evaluate,
    type FIELDS,
    longDate,
    shareState,
    type TakeHomeData,
    type TakeHomeDraft,
    type TakeHomeFormats,
  } from "./take-home-tool";

  interface Props {
    /** The tax year, the sources and the defaults' result, read on the server. */
    data: TakeHomeData;
    locale?: Locale;
  }

  let { data, locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const defaults = (): TakeHomeDraft => ({ ...codec.defaults }) as TakeHomeDraft;
  const sync = createFragmentSync(codec);

  let draft = $state<TakeHomeDraft>(defaults());
  let committed = $state<TakeHomeDraft>(defaults());
  /** Browser locale once mounted; until then the page locale, so hydration matches. */
  let formatLocale = $state<string | null>(null);
  let root: HTMLDivElement;
  let edited = $state(false);
  let hydrated = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");
  let calculate = $state.raw<UkCalculate | undefined>(undefined);
  let loading = $state<"idle" | "loading" | "failed">("idle");

  const formats = $derived(
    formatLocale === null ? contentFormatters(locale) : toolFormatters(formatLocale),
  );
  // Pounds only: the rates and thresholds are the UK's.
  const pounds = $derived(
    formats.number({
      style: "currency",
      currency: "GBP",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
  );
  const plain = $derived(formats.number());
  // Percent units ("20" means 20 %), so "unit" and not "percent", which would print 2,000 %.
  const percentFormat = $derived(
    formats.number({ style: "unit", unit: "percent", maximumFractionDigits: 2 }),
  );
  const format = $derived<TakeHomeFormats>({
    money: pounds.format,
    number: plain.format,
    percent: (rate) => percentFormat.format(Number(rate)),
  });

  const outcome = $derived(evaluate(committed, { locale, format, data, calculate }));
  const errors = $derived(outcome.kind === "invalid" ? outcome.errors : new Map<string, string>());
  const primary = $derived(
    outcome.kind === "ok" ? outcome.items.find((item) => item.primary) : undefined,
  );

  const option = (prefix: string) => (value: string) => ({
    value,
    label: t(`${prefix}.${value}` as Parameters<typeof t>[0], {}, locale),
  });
  const perOptions = $derived(PAY_PERIODS.map(option("th.per")));
  const regionOptions = $derived(UK_REGIONS.map(option("th.region")));
  const loanOptions = $derived(STUDENT_LOANS.map(option("th.studentLoan")));
  const methodOptions = $derived(PENSION_METHODS.map(option("th.pensionMethod")));

  const text = (key: string): string =>
    typeof draft[key] === "string" ? (draft[key] as string) : "";
  const numberOf = (key: string): number | null =>
    typeof draft[key] === "number" ? (draft[key] as number) : null;

  function load(): void {
    if (calculate !== undefined || loading === "loading") return;
    loading = "loading";
    loadUkTakeHome().then(
      (model) => {
        calculate = model;
        loading = "idle";
      },
      () => {
        loading = "failed";
      },
    );
  }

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
    load();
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
    const next = $state.snapshot(draft) as TakeHomeDraft;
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

  // No next step: the card is not shown, and nothing is published for one.
  $effect(() => {
    publishToolState({ nextStep: null, sensitiveKeys: [] }, {});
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
          type="number"
          label={t("th.pay", {}, locale)}
          hint={t("th.pay.hint", {}, locale)}
          error={errors.get("pay")}
          required
          inputmode="decimal"
          min={0}
          max={MAX_PAY}
          step="any"
          bind:value={
            () => numberOf("pay"),
            (value) => {
              draft["pay"] = value ?? null;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="radio"
          segmented
          label={t("th.per", {}, locale)}
          options={perOptions}
          bind:value={
            () => text("per"),
            (value) => {
              draft["per"] = value;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("th.region", {}, locale)}
          hint={t("th.region.hint", {}, locale)}
          options={regionOptions}
          bind:value={
            () => text("region"),
            (value) => {
              draft["region"] = value;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("th.studentLoan", {}, locale)}
          hint={t("th.studentLoan.hint", {}, locale)}
          options={loanOptions}
          bind:value={
            () => text("studentLoan"),
            (value) => {
              draft["studentLoan"] = value;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="checkbox"
          class="wide"
          label={t("th.postgraduateLoan", {}, locale)}
          bind:checked={
            () => draft["postgraduateLoan"] === true,
            (value) => {
              draft["postgraduateLoan"] = value;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="number"
          label={t("th.pension", {}, locale)}
          hint={t("th.pension.hint", {}, locale)}
          error={errors.get("pensionPercent")}
          inputmode="decimal"
          min={0}
          max={100}
          step="any"
          bind:value={
            () => numberOf("pensionPercent"),
            (value) => {
              draft["pensionPercent"] = value ?? null;
            }
          }
        />
      </Deferred>
      <Deferred>
        <Field
          type="select"
          label={t("th.pensionMethod", {}, locale)}
          hint={t("th.pensionMethod.hint", {}, locale)}
          options={methodOptions}
          bind:value={
            () => text("pensionMethod"),
            (value) => {
              draft["pensionMethod"] = value;
            }
          }
        />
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
        <!-- A focusable scroll region on narrow screens, as the loan schedule (WCAG 2.1.1). -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="scroll" role="region" tabindex="0" aria-labelledby={`${uid}-breakdown`}>
          <table data-result="breakdown">
            <caption id={`${uid}-breakdown`}>{t("th.breakdown", {}, locale)}</caption>
            <thead>
              <tr>
                <th scope="col">{t("th.column.item", {}, locale)}</th>
                {#each PAY_PERIODS as period (period)}
                  <th scope="col">{t(`th.column.${period}`, {}, locale)}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each outcome.rows as row (row.key)}
                <tr class={[row.key === "takeHome" && "total"]} data-row={row.key}>
                  <th scope="row">{row.label}</th>
                  {#each PAY_PERIODS as period (period)}
                    <td>{row.values[period]}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#each outcome.notes as note (note.key)}
          <p class="note" data-result={`note-${note.key}`}>{note.text}</p>
        {/each}
        <p class="note" data-result="rounding">{t("th.rounding", {}, locale)}</p>
      {:else if outcome.kind === "pending"}
        <p class="invalid" role="status" data-result="status">
          {t(loading === "failed" ? "th.loadError" : "th.loading", {}, locale)}
        </p>
      {:else}
        <p class="invalid">{t("ln.invalid", {}, locale)}</p>
      {/if}
      <div class="note source" data-result="source">
        <p data-result="tax-year">
          {t(
            "th.taxYear",
            {
              label: data.taxYear.label,
              from: longDate(data.taxYear.from, locale),
              to: longDate(data.taxYear.to, locale),
            },
            locale,
          )}
        </p>
        <p>{t("th.sources", {}, locale)}</p>
        <ul>
          {#each data.sources as source (source.id)}
            <li>
              <a href={source.url}>{source.title}</a>
              ({t(
                "th.source",
                { authority: source.authority, date: longDate(source.checked, locale) },
                locale,
              )})
            </li>
          {/each}
        </ul>
      </div>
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

      /* The checkbox spans the row, under the student loan plan. */
      .inputs :global(.wide) {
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

    .scroll {
      overflow-x: auto;
      border: 1px solid var(--hairline);
      border-radius: var(--r-control);
    }

    table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--font-size-sm);
      font-variant-numeric: tabular-nums;
    }

    caption {
      padding: var(--space-2) var(--space-3);
      text-align: start;
      color: var(--muted);
    }

    th,
    td {
      padding: var(--space-1) var(--space-3);
      border-block-start: 1px solid var(--hairline);
      text-align: end;
      white-space: nowrap;
    }

    th[scope="row"],
    thead th:first-child {
      text-align: start;
      white-space: normal;
    }

    thead th {
      font-weight: var(--font-weight-medium);
    }

    .total th,
    .total td {
      font-weight: var(--font-weight-bold);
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

    .source ul {
      margin: 0;
      padding-inline-start: var(--space-4);
    }

    .source a {
      color: inherit;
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
