// Scales for the hand-written SVG charts. Pure functions, no DOM.

export interface Ticks {
  /** Tick values from 0 up to `top`, evenly spaced by `step`. */
  readonly values: readonly number[];
  readonly step: number;
  /** The top of the value axis; at least the largest value. */
  readonly top: number;
}

const NICE = [1, 2, 2.5, 5, 10];

/** Value-axis ticks from 0 to a "nice" top at or above `max`: 1, 2, 2.5 or 5 × 10^k steps. */
export function niceTicks(max: number, intervals = 4): Ticks {
  if (!(max > 0) || !Number.isFinite(max)) return { values: [0], step: 1, top: 1 };
  const raw = max / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (NICE.find((nice) => nice * magnitude >= raw) ?? 10) * magnitude;
  const count = Math.ceil(max / step);
  const values = Array.from({ length: count + 1 }, (_, i) => Number((i * step).toPrecision(12)));
  return { values, step, top: Math.max(values[count] ?? max, max) };
}

/** The most category labels on the x axis; at 360 px they stay about 30 px apart. */
export const MAX_X_LABELS = 6;
/** Fewer bars than this are centred in this many slots, so one bar is not plot-wide. */
export const MIN_SLOTS = 8;
const LABEL_STEPS = [1, 2, 5, 10, 20, 25, 50];

/** Label every `step`-th category (1-based): the smallest step that keeps MAX_X_LABELS or fewer. */
export function labelStep(count: number): number {
  return (
    LABEL_STEPS.find((step) => Math.floor(count / step) <= MAX_X_LABELS) ??
    Math.ceil(count / MAX_X_LABELS)
  );
}

export interface Slots {
  /** Slots across the plot: `count`, or MIN_SLOTS when there are fewer bars. */
  readonly slots: number;
  /** Empty slots before the first bar, so few bars sit in the middle. */
  readonly offset: number;
  /** Bar width as a share of its slot; the rest is the gap between bars. */
  readonly fill: number;
}

export function slots(count: number): Slots {
  const total = Math.max(count, MIN_SLOTS);
  return { slots: total, offset: (total - count) / 2, fill: count > 30 ? 0.8 : 0.6 };
}

/** Centre of bar `index` (0-based) as a percentage of the plot width. */
export function barCentre(layout: Slots, index: number): number {
  return ((layout.offset + index + 0.5) / layout.slots) * 100;
}
