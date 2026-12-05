// Build only: what the inflation page passes to its island (ToolIsland.astro), from the CPI
// dataset loaded with loadCpiDataset() on the server. Each series' months, gaps and credit line,
// and the index values of the default months, so the server render shows the default result and
// no download is needed for it. The rest of the dataset loads in the browser after hydration.
import { cpiValue } from "../../data/cpi";
import type { CpiDataset } from "../../data/cpi/schema";
import { INFLATION_CURRENCIES } from "../../lib/finance/inflation";
import { DEFAULTS, type IslandData, type IslandSeries } from "./inflation-tool";

export function islandData(dataset: CpiDataset): IslandData {
  const entries = INFLATION_CURRENCIES.map((code): [string, IslandSeries] => {
    const series = dataset.currencies[code];
    if (!series) throw new Error(`The CPI dataset has no ${code} series`);
    const seed: Record<string, number> = {};
    for (const period of [DEFAULTS.from, DEFAULTS.to]) {
      const value = cpiValue(series, period);
      if (typeof value !== "number") throw new Error(`No ${code} index value for ${period}`);
      seed[period] = value;
    }
    return [
      code,
      {
        firstPeriod: series.source.firstPeriod,
        lastPeriod: series.source.lastPeriod,
        gaps: series.gaps.map((gap) => gap.period),
        gapNotes: Object.fromEntries(series.gaps.map((gap) => [gap.period, gap.note])),
        attribution: series.source.attribution,
        seed,
      },
    ];
  });
  return Object.fromEntries(entries) as unknown as IslandData;
}
