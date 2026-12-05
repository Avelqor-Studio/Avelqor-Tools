import { describe, expect, it } from "vitest";
import type { Outcome } from "../worker/protocol";
import { type BatchEvent, type BatchProgress, MAX_CONCURRENCY, runBatch } from "./index";

type Code = "bad";

interface Deferred {
  readonly input: number;
  readonly signal: AbortSignal;
  resolve(outcome: Outcome<number, Code>): void;
}

/** A task whose calls the test settles by hand, recording how many run at once. */
function manualTask() {
  const calls: Deferred[] = [];
  let running = 0;
  let maxRunning = 0;
  const task = (input: number, { signal }: { signal: AbortSignal }) =>
    new Promise<Outcome<number, Code>>((resolve) => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      calls.push({
        input,
        signal,
        resolve: (outcome) => {
          running--;
          resolve(outcome);
        },
      });
    });
  return { task, calls, maxRunning: () => maxRunning };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const ok = (value: number): Outcome<number, Code> => ({ ok: true, value });

describe("runBatch", () => {
  it("returns one item per input in input order, failures isolated", async () => {
    const items = await runBatch([1, 2, 3, 4], async (n) => {
      if (n === 2) return { ok: false, code: "bad" as const, detail: "two" };
      if (n === 3) throw new Error("three");
      return ok(n * 10);
    });
    expect(items).toEqual([
      { index: 0, status: "done", value: 10 },
      { index: 1, status: "failed", code: "bad", detail: "two" },
      { index: 2, status: "failed", code: "internal-error", detail: "Error: three" },
      { index: 3, status: "done", value: 40 },
    ]);
  });

  it("runs one task at a time by default", async () => {
    const { task, calls, maxRunning } = manualTask();
    const batch = runBatch([1, 2, 3], task);
    for (let i = 0; i < 3; i++) {
      await tick();
      expect(calls).toHaveLength(i + 1);
      calls[i]?.resolve(ok(i));
    }
    await batch;
    expect(maxRunning()).toBe(1);
  });

  it("never exceeds the concurrency limit and clamps it to 1…MAX_CONCURRENCY", async () => {
    for (const [asked, expected] of [
      [2, 2],
      [99, MAX_CONCURRENCY],
      [0, 1],
      [Number.NaN, 1],
    ] as const) {
      const { task, calls, maxRunning } = manualTask();
      const batch = runBatch([1, 2, 3, 4, 5, 6], task, { concurrency: asked });
      for (let settled = 0; settled < 6; settled++) {
        await tick();
        calls[settled]?.resolve(ok(settled));
      }
      await batch;
      expect(maxRunning(), `concurrency ${asked}`).toBe(expected);
    }
  });

  it("cancel: queued items cancelled at once, running ones aborted, a late success discarded", async () => {
    const { task, calls } = manualTask();
    const controller = new AbortController();
    const events: BatchEvent<number, Code>[] = [];
    const batch = runBatch([1, 2, 3, 4], task, {
      concurrency: 2,
      signal: controller.signal,
      onEvent: (event) => events.push(event),
    });
    await tick();
    calls[0]?.resolve(ok(1));
    await tick();
    expect(calls.map(({ input }) => input)).toEqual([1, 2, 3]);
    controller.abort();
    expect(calls[1]?.signal.aborted).toBe(true);
    expect(calls[2]?.signal.aborted).toBe(true);
    calls[1]?.resolve(ok(2));
    calls[2]?.resolve({ ok: false, code: "cancelled", detail: "" });
    const items = await batch;
    expect(items.map(({ status }) => status)).toEqual([
      "done",
      "cancelled",
      "cancelled",
      "cancelled",
    ]);
    expect(calls).toHaveLength(3);
    const last = events.at(-1) as BatchProgress;
    expect(last).toMatchObject({ succeeded: 1, failed: 0, cancelled: 3, total: 4, final: true });
  });

  it("cancels everything when the signal is already aborted", async () => {
    let started = 0;
    const items = await runBatch(
      [1, 2],
      async (n) => {
        started++;
        return ok(n);
      },
      { signal: AbortSignal.abort() },
    );
    expect(started).toBe(0);
    expect(items.map(({ status }) => status)).toEqual(["cancelled", "cancelled"]);
  });

  it("emits item and progress events with counts; announces at most every interval and at the end", async () => {
    let clock = 0;
    const events: BatchEvent<number, Code>[] = [];
    await runBatch(
      [1, 2, 3, 4],
      async (n) => {
        clock += 2000;
        return n === 3 ? { ok: false, code: "bad" as const, detail: "" } : ok(n);
      },
      { announceEveryMs: 5000, now: () => clock, onEvent: (event) => events.push(event) },
    );
    const statuses = events.flatMap((e) =>
      e.type === "item" ? [`${e.item.index}:${e.item.status}`] : [],
    );
    expect(statuses).toEqual([
      "0:running",
      "0:done",
      "1:running",
      "1:done",
      "2:running",
      "2:failed",
      "3:running",
      "3:done",
    ]);
    const progress = events.filter((e): e is BatchProgress => e.type === "progress");
    expect(
      progress.map(({ succeeded, failed, announce, final }) => [
        succeeded,
        failed,
        announce,
        final,
      ]),
    ).toEqual([
      [1, 0, true, false], // t=2000: first announcement
      [2, 0, false, false], // t=4000: 2000 ms since the last one
      [2, 1, false, false], // t=6000: 4000 ms
      [3, 1, true, false], // t=8000: 6000 ms ≥ 5000
      [3, 1, true, true], // final: always announced
    ]);
  });

  it("resolves an empty batch with a final event", async () => {
    const events: BatchEvent<number, Code>[] = [];
    expect(await runBatch([], async () => ok(1), { onEvent: (e) => events.push(e) })).toEqual([]);
    expect(events).toEqual([
      {
        type: "progress",
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        total: 0,
        final: true,
        announce: true,
      },
    ]);
  });
});
