<!--
  Two-series stacked bar chart, hand-written SVG. The bars and the data
  table render from the same `rows`, so they always show the same values. The SVG stretches to the
  container (preserveAspectRatio="none"); its viewBox height equals the CSS height, so vertical
  units are pixels. Axis labels are HTML, positioned in percent, so text never scales with the
  plot and nothing is measured in JS. No animation, no live region: the description updates with
  the data but is never announced.
-->
<script lang="ts">
  import { barCentre, labelStep, niceTicks, slots, type Ticks } from "./scale";

  interface Row {
    /** Short x-axis label (shown for every labelStep-th bar). */
    readonly tick: string;
    /** Row header in the table. */
    readonly label: string;
    /** [bottom, top] segment values, both at least 0. */
    readonly values: readonly [number, number];
    /** The bar's total for the table; the source's own figure, not a re-sum. */
    readonly total: number;
  }

  interface Props {
    title: string;
    /** Concise summary for the SVG's accessible description. */
    description: string;
    /** Table caption. */
    caption: string;
    /** Labels of the [bottom, top] series. */
    series: readonly [string, string];
    categoryLabel: string;
    totalLabel: string;
    tableToggle: string;
    rows: readonly Row[];
    /** Builds the tick formatter once the axis range is known. */
    tickFormat: (ticks: Ticks) => (value: number) => string;
    formatValue: (value: number) => string;
  }

  let {
    title,
    description,
    caption,
    series,
    categoryLabel,
    totalLabel,
    tableToggle,
    rows,
    tickFormat,
    formatValue,
  }: Props = $props();

  /** viewBox height; equals the plot's CSS block size (12.5rem) at the default font size. */
  const HEIGHT = 200;
  /** Viewbox units per slot. */
  const SLOT = 10;
  /** Smallest top segment that gets a 2 px separating gap. */
  const MIN_GAP_SEGMENT = 4;

  const uid = $props.id();
  const ticks = $derived(
    niceTicks(Math.max(0, ...rows.map((row) => row.values[0] + row.values[1]))),
  );
  const formatTick = $derived(tickFormat(ticks));
  const layout = $derived(slots(rows.length));
  const step = $derived(labelStep(rows.length));
  const width = $derived(layout.slots * SLOT);
  const y = (value: number): number => HEIGHT - (Math.min(value, ticks.top) / ticks.top) * HEIGHT;

  const bars = $derived(
    rows.map((row, i) => {
      const [bottom, top] = row.values;
      const base = y(bottom);
      const end = y(bottom + top);
      return {
        x: (layout.offset + i + (1 - layout.fill) / 2) * SLOT,
        base,
        end,
        gap: base - end >= MIN_GAP_SEGMENT && bottom > 0,
        values: row.values,
      };
    }),
  );
</script>

<figure class="chart">
  <figcaption>
    <span class="title">{title}</span>
    <ul class="legend">
      <li><span class="swatch top" aria-hidden="true"></span>{series[1]}</li>
      <li><span class="swatch bottom" aria-hidden="true"></span>{series[0]}</li>
    </ul>
  </figcaption>

  <div class="frame">
    <div class="y-axis" aria-hidden="true">
      {#each ticks.values as value (value)}
        <span>{formatTick(value)}</span>
      {/each}
    </div>
    <svg
      class="plot"
      role="img"
      aria-labelledby={`${uid}-title`}
      aria-describedby={`${uid}-desc`}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      preserveAspectRatio="none"
    >
      <title id={`${uid}-title`}>{title}</title>
      <desc id={`${uid}-desc`}>{description}</desc>
      <defs>
        <pattern id={`${uid}-stripes`} patternUnits="userSpaceOnUse" width={SLOT} height="4">
          <rect class="bottom" width={SLOT} height="3" />
          <rect class="stripe" y="3" width={SLOT} height="1" />
        </pattern>
      </defs>
      {#each ticks.values as value (value)}
        <line
          class={value === 0 ? "baseline" : "grid"}
          x1="0"
          x2={width}
          y1={y(value)}
          y2={y(value)}
          vector-effect="non-scaling-stroke"
        />
      {/each}
      {#each bars as bar, i (i)}
        <g data-values={bar.values.join(" ")}>
          <rect
            fill={`url(#${uid}-stripes)`}
            x={bar.x}
            y={bar.base}
            width={layout.fill * SLOT}
            height={HEIGHT - bar.base}
          />
          <rect
            class="top"
            x={bar.x}
            y={bar.end}
            width={layout.fill * SLOT}
            height={bar.base - bar.end}
          />
          {#if bar.gap}
            <line
              class="gap"
              x1={bar.x}
              x2={bar.x + layout.fill * SLOT}
              y1={bar.base}
              y2={bar.base}
              vector-effect="non-scaling-stroke"
            />
          {/if}
        </g>
      {/each}
    </svg>
    <!-- No viewBox: percent x positions follow the plot width while the text keeps its size. -->
    <svg class="x-axis" aria-hidden="true">
      {#each rows as row, i (i)}
        {#if (i + 1) % step === 0}
          <text x={`${barCentre(layout, i)}%`} y="1em" text-anchor="middle">{row.tick}</text>
        {/if}
      {/each}
    </svg>
  </div>

  <details>
    <summary>{tableToggle}</summary>
    <!-- The table scrolls inside this region at narrow widths; keyboard users need to focus it
         to scroll (WCAG 2.1.1, axe scrollable-region-focusable). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="scroll" role="region" tabindex="0" aria-labelledby={`${uid}-caption`}>
      <table>
        <caption id={`${uid}-caption`}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{categoryLabel}</th>
            <th scope="col">{series[0]}</th>
            <th scope="col">{series[1]}</th>
            <th scope="col">{totalLabel}</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row, i (i)}
            <tr>
              <th scope="row">{row.label}</th>
              <td>{formatValue(row.values[0])}</td>
              <td>{formatValue(row.values[1])}</td>
              <td>{formatValue(row.total)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
</figure>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    /* minmax(0, 1fr): the wide table scrolls inside its region instead of widening the page. */
    .chart {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
      margin: 0;
      min-inline-size: 0;
    }

    figcaption {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-2) var(--space-4);
    }

    .title {
      font-weight: var(--font-weight-medium);
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-4);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--font-size-sm);
    }

    .legend li {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }

    .swatch {
      inline-size: 0.875rem;
      block-size: 0.875rem;
      border-radius: 2px;
    }

    /* Same horizontal stripes as the bars: 3 px color, 1 px surface. */
    .swatch.bottom {
      background: repeating-linear-gradient(
        to bottom,
        var(--chart-neutral) 0 3px,
        var(--surface) 3px 4px
      );
    }

    .swatch.top {
      background-color: var(--chart-result);
    }

    .frame {
      display: grid;
      grid-template-columns: max-content minmax(0, 1fr);
      grid-template-rows: 12.5rem auto;
      column-gap: var(--space-2);
      padding-inline-end: var(--space-3);
      font-size: var(--font-size-sm);
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    /* Ticks are evenly spaced from 0 to the top, so space-between puts each label on its line;
       the half-line margins centre the first and last labels on the plot edges. */
    .y-axis {
      grid-area: 1 / 1;
      display: flex;
      flex-direction: column-reverse;
      justify-content: space-between;
      align-items: end;
      margin-block: -0.5lh;
      white-space: nowrap;
    }

    .plot {
      grid-area: 1 / 2;
      display: block;
      inline-size: 100%;
      block-size: 100%;
      overflow: visible;
    }

    .x-axis {
      grid-area: 2 / 2;
      display: block;
      inline-size: 100%;
      block-size: 1lh;
      margin-block-start: var(--space-1);
      overflow: visible;
    }

    .x-axis text {
      fill: currentColor;
    }

    .grid {
      stroke: var(--hairline);
      stroke-width: 1;
    }

    .baseline {
      stroke: var(--border-input);
      stroke-width: 1;
    }

    .bottom {
      fill: var(--chart-neutral);
    }

    .stripe {
      fill: var(--surface);
    }

    .top {
      fill: var(--chart-result);
    }

    .gap {
      stroke: var(--surface);
      stroke-width: 2;
    }

    summary {
      inline-size: fit-content;
      color: var(--ink);
      cursor: pointer;
    }

    .scroll {
      margin-block-start: var(--space-3);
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

    @media (forced-colors: active) {
      .chart {
        forced-color-adjust: none;
        --chart-neutral: CanvasText;
        --chart-result: Highlight;
        --surface: Canvas;
        --hairline: GrayText;
        --border-input: CanvasText;
        --muted: CanvasText;
        --ink: CanvasText;
        color: CanvasText;
        background-color: Canvas;
      }
    }
  }
</style>
