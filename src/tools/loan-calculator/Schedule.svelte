<!--
  Loan payment schedule and CSV export. The table shows the payments of one loan year
  (12, 26 or 52 rows) so the DOM stays small for a 100-year weekly loan; the CSV has every row.
  The file is built by loanCsv only, prefixed with a UTF-8 BOM, and saved through an in-memory
  Blob: nothing is sent anywhere. The island renders this only for valid input. The mortgage, car
  loan and personal loan pages (LoanTool.svelte) pass their own file name, columns and caption;
  the loan calculator uses the defaults.
-->
<script lang="ts">
  import { Download } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { type Locale, t, type UiKey } from "../../i18n";
  import { saveBlob } from "../../lib/files/download";
  import {
    type LoanResult,
    minorDigits,
    PERIODS_PER_YEAR,
    type Frequency,
  } from "../../lib/finance";
  import { CSV_COLUMNS, type CsvColumn, loanCsv } from "./csv";

  type AmountColumn = Exclude<CsvColumn, "period" | "date">;

  interface Props {
    result: LoanResult;
    frequency: Frequency;
    /** ISO 4217 code of the shown currency: CSV headers and minor-unit rounding. */
    currency: string;
    locale: Locale;
    /** Table amounts, in the summary's currency format. */
    formatValue: (value: number) => string;
    /** Payment and year numbers. */
    formatNumber: (value: number) => string;
    /** A `YYYY-MM-DD` date for the table; null while the dates are not known yet. */
    formatDate: ((iso: string) => string) | null;
    /** Called with the file name once a download has been handed to the browser. */
    ondownload: (file: string) => void;
    /** CSV file name. */
    file?: string;
    /** Table and CSV columns, in order. */
    columns?: readonly CsvColumn[];
    /** UI string key of the table caption; takes `year` and `count`. */
    caption?: UiKey;
  }

  let {
    result,
    frequency,
    currency,
    locale,
    formatValue,
    formatNumber,
    formatDate,
    ondownload,
    file = "loan-schedule.csv",
    columns = CSV_COLUMNS,
    caption = "ln.schedule.caption",
  }: Props = $props();

  const BOM = String.fromCharCode(0xfeff);
  const AMOUNTS = $derived(
    columns.filter((column): column is AmountColumn => column !== "period" && column !== "date"),
  );

  const uid = $props.id();
  /** 1-based loan year shown. */
  let year = $state(1);

  const perYear = $derived(PERIODS_PER_YEAR[frequency]);
  const years = $derived(Math.ceil(result.schedule.length / perYear));
  // Clamped here too, so rows are right before the effect below stores the clamp.
  const shownYear = $derived(Math.min(year, years));
  const rows = $derived(result.schedule.slice((shownYear - 1) * perYear, shownYear * perYear));
  const yearOptions = $derived(
    Array.from({ length: years }, (_, index) => ({
      value: String(index + 1),
      label: t("ln.schedule.yearOption", { year: formatNumber(index + 1) }, locale),
    })),
  );
  const ESCAPES: Readonly<Record<string, string>> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  };
  const escape = (text: string) => text.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char);

  /**
   * The shown rows as one HTML string, every value escaped. Hydration adopts the server's rows
   * as they are, with no block or effect per row or cell, and the switch to the browser locale
   * replaces them in one go (TBT, PERF budgets). The markup is what a loop would render.
   */
  const body = $derived(
    rows
      .map(
        (row) =>
          `<tr><th scope="row">${escape(formatNumber(row.period))}</th>` +
          `<td class="date">${escape(formatDate ? formatDate(row.date) : "–")}</td>` +
          AMOUNTS.map((column) => `<td>${escape(formatValue(row[column]))}</td>`).join("") +
          "</tr>",
      )
      .join(""),
  );
  const labels = $derived(
    Object.fromEntries(
      AMOUNTS.map((column) => [column, t(`ln.schedule.col.${column}`, {}, locale)]),
    ) as Record<AmountColumn, string>,
  );

  // Inputs that shorten the term clamp the chosen year to the new last year; it stays clamped.
  $effect.pre(() => {
    if (year > years) year = years;
  });

  /** CSV header labels: amounts carry the ISO code, since the values have no symbol. */
  function csvHeaders(): Record<CsvColumn, string> {
    const headers = {
      period: t("ln.schedule.col.period", {}, locale),
      date: t("ln.schedule.col.date", {}, locale),
    } as Record<CsvColumn, string>;
    for (const column of AMOUNTS) {
      headers[column] = t("ln.schedule.csvAmount", { label: labels[column], currency }, locale);
    }
    return headers;
  }

  function download(): void {
    const csv = loanCsv(result.schedule, csvHeaders(), minorDigits(currency), columns);
    // The BOM lets Excel read the file as UTF-8 when it is opened by double-click.
    saveBlob(new Blob([BOM, csv], { type: "text/csv;charset=utf-8" }), file);
    ondownload(file);
  }
</script>

<section class="schedule" aria-labelledby={`${uid}-title`}>
  <h3 id={`${uid}-title`}>{t("ln.schedule.title", {}, locale)}</h3>
  <div class="controls">
    {#if years > 1}
      <Field
        type="select"
        label={t("ln.schedule.year", {}, locale)}
        options={yearOptions}
        bind:value={() => String(shownYear), (next) => (year = Number(next))}
      />
    {/if}
    <Button variant="secondary" icon={Download} onclick={download}
      >{t("ln.schedule.download", {}, locale)}</Button
    >
  </div>

  <!-- Same focusable scroll region as the compound interest schedule (WCAG 2.1.1). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="scroll" role="region" tabindex="0" aria-labelledby={`${uid}-caption`}>
    <table>
      <caption id={`${uid}-caption`}
        >{t(
          caption,
          { year: formatNumber(shownYear), count: formatNumber(result.schedule.length) },
          locale,
        )}</caption
      >
      <thead>
        <tr>
          <th scope="col">{t("ln.schedule.col.period", {}, locale)}</th>
          <th scope="col">{t("ln.schedule.col.date", {}, locale)}</th>
          {#each AMOUNTS as column (column)}
            <th scope="col">{labels[column]}</th>
          {/each}
        </tr>
      </thead>
      <!-- Escaped values only (`body`). -->
      <tbody>{@html body}</tbody>
    </table>
  </div>
</section>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .schedule {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--space-3);
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: var(--space-3) var(--space-6);
    }

    .scroll {
      max-block-size: 24rem;
      overflow: auto;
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

    /* Body rows come from `body` ({@html}), so their cells carry no scoping class: :global. */
    table :global(th),
    table :global(td) {
      padding: var(--space-1) var(--space-3);
      border-block-start: 1px solid var(--hairline);
      text-align: end;
      white-space: nowrap;
    }

    table :global(th[scope="row"]),
    thead th:first-child,
    thead th:nth-child(2),
    table :global(.date) {
      text-align: start;
    }

    thead th {
      position: sticky;
      inset-block-start: 0;
      background-color: var(--surface);
      font-weight: var(--font-weight-medium);
    }
  }
</style>
