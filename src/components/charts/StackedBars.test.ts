// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import StackedBars from "./StackedBars.svelte";
import { MAX_X_LABELS } from "./scale";

type Row = { tick: string; label: string; values: readonly [number, number]; total: number };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const rowsFor = (count: number, grow = 1000): Row[] =>
  Array.from({ length: count }, (_, i) => {
    const values = [grow * (i + 1), (grow / 10) * (i + 1) ** 1.5] as const;
    return { tick: String(i + 1), label: String(i + 1), values, total: values[0] + values[1] };
  });

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

function render(rows: readonly Row[], description = "Summary of the chart."): void {
  component = mount(StackedBars, {
    target,
    props: {
      title: "Balance by year",
      description,
      caption: "Every year",
      series: ["Contributions", "Interest"],
      categoryLabel: "Year",
      totalLabel: "Balance",
      tableToggle: "Show the data as a table",
      rows,
      tickFormat: () => (value: number) => `$${value}`,
      formatValue: money.format,
    },
  });
  flushSync();
}

const svg = () => target.querySelector<SVGSVGElement>('svg[role="img"]');
const bars = () => [...target.querySelectorAll<SVGGElement>("g[data-values]")];
const tableRows = () =>
  [...target.querySelectorAll("tbody tr")].map((tr) =>
    [...tr.children].map((cell) => cell.textContent?.trim() ?? ""),
  );
const xLabels = () =>
  [...target.querySelectorAll(".x-axis text")].map((el) => el.textContent?.trim());
const yLabels = () =>
  [...target.querySelectorAll(".y-axis span")].map((el) => el.textContent?.trim());

beforeEach(() => {
  target = document.createElement("div");
  document.body.append(target);
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  target.remove();
});

describe("StackedBars", () => {
  it("draws the same values the table lists, row for row", () => {
    const rows = rowsFor(12);
    render(rows);
    const drawn = bars().map((g) => g.dataset["values"]?.split(" ").map(Number));
    expect(drawn).toEqual(rows.map((row) => [...row.values]));
    expect(tableRows()).toEqual(
      bars().map((g, i) => {
        const [bottom = 0, top = 0] = (g.dataset["values"] ?? "").split(" ").map(Number);
        return [
          rows[i]?.label,
          money.format(bottom),
          money.format(top),
          money.format(bottom + top),
        ];
      }),
    );
  });

  it("starts the value axis at 0 and stands every bar on it", () => {
    render(rowsFor(10));
    expect(yLabels()[0]).toBe("$0");
    const [, , , height] = (svg()?.getAttribute("viewBox") ?? "").split(" ").map(Number);
    const baseline = target.querySelector(".baseline");
    expect(Number(baseline?.getAttribute("y1"))).toBe(height);
    for (const g of bars()) {
      const bottom = g.querySelector("rect");
      expect(Number(bottom?.getAttribute("y")) + Number(bottom?.getAttribute("height"))).toBe(
        height,
      );
    }
    // The top tick is at or above the tallest bar.
    const tops = bars().map((g) => Number(g.querySelector("rect.top")?.getAttribute("y")));
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(0);
  });

  it("labels one bar for a 1-year horizon", () => {
    render(rowsFor(1));
    expect(bars()).toHaveLength(1);
    expect(xLabels()).toEqual(["1"]);
  });

  it("thins 100 years to every 20th label and keeps every bar and table row", () => {
    render(rowsFor(100));
    expect(bars()).toHaveLength(100);
    expect(tableRows()).toHaveLength(100);
    expect(xLabels()).toEqual(["20", "40", "60", "80", "100"]);
    expect(xLabels().length).toBeLessThanOrEqual(MAX_X_LABELS);
  });

  it("names the SVG and describes it without a live region", () => {
    render(rowsFor(3), "First description.");
    const chart = svg();
    const name = target.querySelector(`#${chart?.getAttribute("aria-labelledby")}`);
    const desc = target.querySelector(`#${chart?.getAttribute("aria-describedby")}`);
    expect(name?.textContent).toBe("Balance by year");
    expect(desc?.textContent).toBe("First description.");
    expect(target.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
    // Nothing in the chart takes focus except the disclosure and the table's scroll region.
    expect(target.querySelectorAll("svg [tabindex], svg a")).toHaveLength(0);
    expect(target.querySelector("details summary")?.textContent).toBe("Show the data as a table");
    expect(target.querySelector("details")?.open).toBe(false);
    for (const axis of target.querySelectorAll(".y-axis, .x-axis")) {
      expect(axis.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("keeps a zero balance on a flat 0 axis", () => {
    render([{ tick: "1", label: "1", values: [0, 0], total: 0 }]);
    expect(yLabels()).toEqual(["$0"]);
    expect(target.querySelector("rect.top")?.getAttribute("height")).toBe("0");
  });

  it("shows the source total in the table, not a re-sum", () => {
    render([{ tick: "1", label: "1", values: [1, 2], total: 3.5 }]);
    expect(tableRows()[0]?.[3]).toBe("$3.50");
  });
});
