// Batch runner: runs one task per input with bounded
// concurrency. A failed or throwing task fails only its own item; cancelling marks every item
// not yet finished as cancelled. Progress events carry the counts a tool announces in its live
// region, at most every `announceEveryMs`.
import { type CommonCode, cancelled, type Outcome, toFailure } from "../worker/protocol";

/** Most tasks in flight. Default 1: each image task can hold hundreds of MB. */
export const MAX_CONCURRENCY = 4;
const DEFAULT_ANNOUNCE_MS = 5000;

export type BatchItem<Value, Code extends string> =
  | { readonly index: number; readonly status: "queued" | "running" | "cancelled" }
  | { readonly index: number; readonly status: "done"; readonly value: Value }
  | {
      readonly index: number;
      readonly status: "failed";
      readonly code: Code | CommonCode;
      readonly detail: string;
    };

export interface BatchProgress {
  readonly type: "progress";
  readonly succeeded: number;
  readonly failed: number;
  readonly cancelled: number;
  readonly total: number;
  /** The last event of the batch. */
  readonly final: boolean;
  /** True on the final event and at most once per `announceEveryMs` before it. */
  readonly announce: boolean;
}

export type BatchEvent<Value, Code extends string> =
  | { readonly type: "item"; readonly item: BatchItem<Value, Code> }
  | BatchProgress;

export interface TaskContext {
  readonly index: number;
  /** Aborted when the batch is cancelled. The task should settle soon after. */
  readonly signal: AbortSignal;
}

export interface BatchOptions<Value, Code extends string> {
  /** Tasks in flight, 1 to MAX_CONCURRENCY (clamped). Default 1. */
  readonly concurrency?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onEvent?: ((event: BatchEvent<Value, Code>) => void) | undefined;
  readonly announceEveryMs?: number | undefined;
  /** Clock for the announcement throttle (tests). */
  readonly now?: (() => number) | undefined;
}

/** Runs `task` for every input and resolves with one item per input, in input order. */
export async function runBatch<Input, Value, Code extends string>(
  inputs: readonly Input[],
  task: (input: Input, context: TaskContext) => Promise<Outcome<Value, Code>>,
  options: BatchOptions<Value, Code> = {},
): Promise<BatchItem<Value, Code>[]> {
  const { onEvent, now = Date.now } = options;
  const announceEveryMs = options.announceEveryMs ?? DEFAULT_ANNOUNCE_MS;
  const concurrency = Math.min(
    MAX_CONCURRENCY,
    Math.max(1, Math.trunc(options.concurrency ?? 1) || 1),
  );
  const total = inputs.length;
  const items: BatchItem<Value, Code>[] = inputs.map((_, index) => ({ index, status: "queued" }));
  const counts = { succeeded: 0, failed: 0, cancelled: 0 };
  let lastAnnounce = Number.NEGATIVE_INFINITY;
  let next = 0;

  const controller = new AbortController();
  const { signal } = controller;

  function progress(final: boolean): void {
    const time = now();
    const announce = final || time - lastAnnounce >= announceEveryMs;
    if (announce) lastAnnounce = time;
    onEvent?.({ type: "progress", ...counts, total, final, announce });
  }

  function set(item: BatchItem<Value, Code>): void {
    items[item.index] = item;
    onEvent?.({ type: "item", item });
  }

  function finish(item: BatchItem<Value, Code>): void {
    if (item.status === "done") counts.succeeded++;
    else if (item.status === "failed") counts.failed++;
    else counts.cancelled++;
    set(item);
    progress(false);
  }

  function cancelQueued(): void {
    for (; next < total; next++) finish({ index: next, status: "cancelled" });
  }

  const onAbort = () => {
    controller.abort();
    cancelQueued();
  };
  if (options.signal?.aborted) onAbort();
  else options.signal?.addEventListener("abort", onAbort, { once: true });

  async function lane(): Promise<void> {
    while (next < total && !signal.aborted) {
      const index = next++;
      set({ index, status: "running" });
      let outcome: Outcome<Value, Code>;
      try {
        outcome = await task(inputs[index] as Input, { index, signal });
      } catch (error) {
        outcome = toFailure(error);
      }
      // A success that arrives after the cancel is discarded: the user asked to stop.
      if (signal.aborted) outcome = cancelled();
      if (outcome.ok) finish({ index, status: "done", value: outcome.value });
      else if (outcome.code === "cancelled") finish({ index, status: "cancelled" });
      else finish({ index, status: "failed", code: outcome.code, detail: outcome.detail });
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, lane));
  options.signal?.removeEventListener("abort", onAbort);
  progress(true);
  return items;
}
