<!--
  Compound interest schedule and CSV export. The table shows
  logic.ts's yearly rows, or the 12 months of one chosen year, with CSV_COLUMNS in file order.
  One year at a time keeps the DOM small at 100+ years; the monthly CSV has every month. Both
  files come from scheduleCsv only, prefixed with a UTF-8 BOM, and are saved through an
  in-memory Blob: nothing is sent anywhere. The island renders this only for valid input.
-->
<script lang="ts">
  import { Download } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { type Locale, t } from "../../i18n";
  import { minorDigits } from "../../lib/finance";
  import { CSV_COLUMNS, type Result, type ScheduleRow, scheduleCsv } from "./logic";

  type View = "yearly" | "monthly";
  type Column = (typeof CSV_COLUMNS)[number];
  type AmountColumn = Exclude<Column, "period">;

  interface Props {
    result: Result;
    /** ISO 4217 code of the shown currency: CSV headers and minor-unit rounding. */
    currency: string;
    locale: Locale;
    /** Table amounts, in the summary's currency format. */
    formatValue: (value: number) => string;
    /** Year and month numbers. */
    formatNumber: (value: number) => string;
    /** Called with the file name once a download has been handed to the browser. */
    ondownload: (file: string) => void;
  }

  let { result, currency, locale, formatValue, formatNumber, ondownload }: Props = $props();

  const VIEWS = ["yearly", "monthly"] as const satisfies readonly View[];
  const BOM = String.fromCharCode(0xfeff);
  const AMOUNTS = CSV_COLUMNS.filter((column): column is AmountColumn => column !== "period");

  const uid = $props.id();
  let view = $state<View>("yearly");
  /** 1-based year shown in monthly view. */
  let year = $state(1);

  const years = $derived(result.yearly.length);
  // Clamped here too, so rows are right before the effect below stores the clamp.
  const shownYear = $derived(Math.min(year, years));
  const rows = $derived(
    view === "yearly" ? result.yearly : result.monthly.slice((shownYear - 1) * 12, shownYear * 12),
  );
  const viewOptions = $derived(
    VIEWS.map((value) => ({ value, label: t(`ci.schedule.view.${value}`, {}, locale) })),
  );
  const labels = $derived(
    Object.fromEntries(
      AMOUNTS.map((column) => [column, t(`ci.schedule.col.${column}`, {}, locale)]),
    ) as Record<AmountColumn, string>,
  );

  /** A yearly row's label; a final part-year says how many months it covers. */
  function yearLabel(row: ScheduleRow): string {
    const period = formatNumber(row.period);
    return row.months < 12
      ? t("ci.chart.partYear", { year: period, months: formatNumber(row.months) }, locale)
      : period;
  }

  const yearOptions = $derived(
    view === "monthly"
      ? result.yearly.map((row) => ({ value: String(row.period), label: yearLabel(row) }))
      : [],
  );

  function setView(next: View): void {
    // Monthly view always opens on year 1.
    if (next === "monthly" && view !== "monthly") year = 1;
    view = next;
  }

  // Inputs that shorten the term clamp the chosen year to the new last year; it stays clamped.
  $effect.pre(() => {
    if (year > years) year = years;
  });

  /** CSV header labels: amounts carry the ISO code, since the values have no symbol. */
  function csvHeaders(of: View): Record<Column, string> {
    const headers = { period: t(`ci.schedule.col.period.${of}`, {}, locale) } as Record<
      Column,
      string
    >;
    for (const column of AMOUNTS) {
      headers[column] = t("ci.schedule.csvAmount", { label: labels[column], currency }, locale);
    }
    return headers;
  }

  function download(of: View): void {
    const csv = scheduleCsv(result[of], csvHeaders(of), minorDigits(currency));
    const file = `compound-interest-schedule-${of}.csv`;
    // The BOM lets Excel read the file as UTF-8 when it is opened by double-click.
    const url = URL.createObjectURL(new Blob([BOM, csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = file;
    link.click();
    // Revoked on the next task: a synchronous revoke can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 0);
    ondownload(file);
  }
</script>

<section class="schedule" aria-labelledby={`${uid}-title`}>
  <h3 id={`${uid}-title`}>{t("ci.schedule.title", {}, locale)}</h3>
  <div class="controls">
    <Field
      type="radio"
      label={t("ci.schedule.view", {}, locale)}
      name={`${uid}-view`}
      options={viewOptions}
      bind:value={() => view, (next) => setView(next as View)}
    />
    {#if view === "monthly"}
      <Field
        type="select"
        label={t("ci.schedule.year", {}, locale)}
        options={yearOptions}
        bind:value={() => String(shownYear), (next) => (year = Number(next))}
      />
    {/if}
    <div class="downloads">
      <Button variant="secondary" icon={Download} onclick={() => download("yearly")}
        >{t("ci.schedule.downloadYearly", {}, locale)}</Button
      >
      <Button variant="secondary" icon={Download} onclick={() => download("monthly")}
        >{t("ci.schedule.downloadMonthly", {}, locale)}</Button
      >
    </div>
  </div>

  <!-- Same focusable scroll region as the chart's table (WCAG 2.1.1). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="scroll" role="region" tabindex="0" aria-labelledby={`${uid}-caption`}>
    <table>
      <caption id={`${uid}-caption`}
        >{view === "yearly"
          ? t("ci.schedule.caption.yearly", {}, locale)
          : t(
              "ci.schedule.caption.monthly",
              { year: yearLabel(result.yearly[shownYear - 1] as ScheduleRow) },
              locale,
            )}</caption
      >
      <thead>
        <tr>
          <th scope="col">{t(`ci.schedule.col.period.${view}`, {}, locale)}</th>
          {#each AMOUNTS as column (column)}
            <th scope="col">{labels[column]}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.period)}
          <tr>
            <th scope="row">{view === "yearly" ? yearLabel(row) : formatNumber(row.period)}</th>
            {#each AMOUNTS as column (column)}
              <td>{formatValue(row[column])}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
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

    .controls,
    .downloads {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: var(--space-3) var(--space-6);
    }

    .downloads {
      gap: var(--space-3);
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
    }

    thead th {
      position: sticky;
      inset-block-start: 0;
      background-color: var(--surface);
      font-weight: var(--font-weight-medium);
    }
  }
</style>
