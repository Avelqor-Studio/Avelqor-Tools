import { describe, expect, it, vi } from "vitest";
import type { WorkerClient } from "../../lib/worker/client";
import { failure } from "../../lib/worker/protocol";
import { needsRestart, withRestarts } from "./client";
import { DEFAULT_OPTIONS, type HeicOps } from "./logic";

const converted = (width: number, height: number) =>
  ({ ok: true, value: { blob: new Blob(), width, height, notes: [] } }) as const;

describe("HEIC Worker restarts", () => {
  it("restarts after an image above 16 MP, not at or below it", () => {
    expect(needsRestart(converted(4032, 3024))).toBe(false); // 12 MP
    expect(needsRestart(converted(4000, 4000))).toBe(false); // exactly 16,000,000
    expect(needsRestart(converted(4001, 4000))).toBe(true);
    expect(needsRestart(converted(5712, 4284))).toBe(true); // 24 MP
  });

  it("restarts after failures that reached the decoder, not after the input check", () => {
    for (const code of [
      "damaged",
      "out-of-memory",
      "too-many-pixels",
      "cancelled",
      "internal-error",
    ] as const)
      expect(needsRestart(failure(code, ""))).toBe(true);
    for (const code of ["not-heic", "read-failed", "worker-unavailable"] as const)
      expect(needsRestart(failure(code, ""))).toBe(false);
  });

  it("terminates the Worker client exactly when a restart is needed", async () => {
    const outcomes = [converted(8064, 6048), converted(1200, 800), failure("not-heic", "")];
    const run = vi.fn(async () => outcomes.shift() ?? failure("internal-error", ""));
    const terminate = vi.fn();
    const client = withRestarts({ run, terminate } as unknown as WorkerClient<HeicOps>);
    const file = new File([], "a.heic");
    const signal = new AbortController().signal;

    await client.convert(file, DEFAULT_OPTIONS, signal);
    expect(run).toHaveBeenLastCalledWith("convert", { file, options: DEFAULT_OPTIONS }, { signal });
    expect(terminate).toHaveBeenCalledTimes(1);
    await client.convert(file, DEFAULT_OPTIONS);
    await client.convert(file, DEFAULT_OPTIONS);
    expect(terminate).toHaveBeenCalledTimes(1);
  });
});
