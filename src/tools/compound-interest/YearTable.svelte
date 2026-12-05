<!--
  The year table and its CSV for the investment, retirement and savings goal pages (GrowthTool):
  one row per year with the columns the tool names. The CSV (UTF-8 with BOM, RFC 4180, CRLF,
  "." decimals, amounts rounded to the currency's minor unit, the ISO code in amount headers, no
  symbols) is built in memory and saved through a Blob: nothing is sent anywhere. Rendered only
  for valid input.
-->
<script lang="ts">
  import { Download } from "lucide";
  import Button from "../../components/core/Button.svelte";
  import { type Locale, t } from "../../i18n";
  import { saveBlob } from "../../lib/files/download";
  import { csvText, minorDigits, toFixedMinor } from "../../lib/finance";
  import type { GrowthTable } from "./growth-tool";

  interface Props {
    table: GrowthTable;
    /** ISO 4217 code of the shown currency: CSV headers and minor-unit rounding. */
    currency: string;
    locale: Locale;
    formatMoney: (value: number) => string;
    formatNumber: (value: number) => string;
    /** Called with the file name once a download has been handed to the browser. */
    ondownload: (file: string) => void;
  }

  let { table, currency, locale, formatMoney, formatNumber, ondownload }: Props = $props();

  const BOM = String.fromCharCode(0xfeff);
  const uid = $props.id();

  const cell = (kind: "money" | "number", value: number | undefined) =>
    value === undefined ? "" : kind === "money" ? formatMoney(value) : formatNumber(value);

  /**
   * Every row's cells as text, the first one (the year or age) apart for its row header. One
   * derived array and plain loops keep hydration cheap on long tables (the retirement plan has
   * a row per year of age): no block or effect per cell.
   */
  const cells = $derived(
    table.rows.map((row) => {
      const [first, ...rest] = table.columns.map(({ key, kind }) => cell(kind, row[key]));
      return { head: first ?? "", rest };
    }),
  );

  function download(): void {
    const digits = minorDigits(currency);
    const csv = csvText([
      table.columns.map(({ label, kind }) => {
        const text = t(label, {}, locale);
        return kind === "money" ? t("gr.table.csvAmount", { label: text, currency }, locale) : text;
      }),
      ...table.rows.map((row) =>
        table.columns.map(({ key, kind }) => {
          const value = row[key] ?? 0;
          return kind === "money" ? toFixedMinor(value, digits) : String(value);
        }),
      ),
    ]);
    // The BOM lets Excel read the file as UTF-8 when it is opened by double-click.
    saveBlob(new Blob([BOM, csv], { type: "text/csv;charset=utf-8" }), table.file);
    ondownload(table.file);
  }
</script>

<section class="schedule" aria-labelledby={`${uid}-title`}>
  <h3 id={`${uid}-title`}>{t("gr.table.title", {}, locale)}</h3>
  <div class="controls">
    <Button variant="secondary" icon={Download} onclick={download}
      >{t("gr.table.download", {}, locale)}</Button
    >
  </div>

  <!-- Same focusable scroll region as the other schedules (WCAG 2.1.1). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="scroll" role="region" tabindex="0" aria-labelledby={`${uid}-caption`}>
    <table>
      <caption id={`${uid}-caption`}
        >{t(table.caption, { count: formatNumber(table.rows.length) }, locale)}</caption
      >
      <thead>
        <tr>
          {#each table.columns as column (column.key)}
            <th scope="col">{t(column.label, {}, locale)}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each cells as row}
          <tr>
            <th scope="row">{row.head}</th>
            {#each row.rest as text}
              <td>{text}</td>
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
