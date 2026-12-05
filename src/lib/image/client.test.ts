import { describe, expect, it, vi } from "vitest";
import type { WorkerClient } from "../worker/client";
import { failure, type Outcome } from "../worker/protocol";
import { createImageClient, type LoadFallback, needsRestart } from "./client";
import { WORKER_RESTART_PIXELS } from "./limits";
import type { ImageEnv, Processed, ProcessJob } from "./pipeline";
import type { ImageOps } from "./serve";

type Ops = ImageOps<null, never>;

const processed = (width: number, height: number): Processed => ({
  blob: new Blob([]),
  width,
  height,
  source: { width, height },
  input: "png",
  format: "png",
  notes: [],
});

const job: ProcessJob<null> = {
  file: new Blob([]),
  accept: ["png"],
  params: null,
  output: { format: "same", quality: 0.9 },
};

function fakeWorker(outcomes: Outcome<unknown, string>[]) {
  const calls: string[] = [];
  const terminate = vi.fn();
  const client = {
    run: vi.fn(async (op: string) => {
      calls.push(op);
      return outcomes.shift() ?? failure("internal-error", "no outcome left");
    }),
    terminate,
  } as unknown as WorkerClient<Ops>;
  return { client, calls, terminate };
}

describe("needsRestart", () => {
  it("restarts after a large image or a failure past the input check", () => {
    expect(needsRestart({ ok: true, value: processed(1000, 1000) })).toBe(false);
    expect(needsRestart({ ok: true, value: processed(WORKER_RESTART_PIXELS, 2) })).toBe(true);
    expect(needsRestart(failure("unsupported-format", "other"))).toBe(false);
    expect(needsRestart(failure("heic-unsupported", "heic"))).toBe(false);
    expect(needsRestart(failure("damaged", ""))).toBe(true);
    expect(needsRestart(failure("cancelled", ""))).toBe(true);
  });
});

describe("createImageClient", () => {
  const plan = () => ({
    ok: true as const,
    value: { width: 1, height: 1, crop: null, upscaled: false },
  });

  it("returns the Worker's outcome and restarts it when needed", async () => {
    const worker = fakeWorker([{ ok: true, value: processed(10, 10) }, failure("damaged", "")]);
    const client = createImageClient<null, never>(worker.client, plan);
    expect(await client.process(job)).toMatchObject({ ok: true });
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(await client.process(job)).toMatchObject({ code: "damaged" });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("switches to the page fallback for good when the Worker has no OffscreenCanvas", async () => {
    const worker = fakeWorker([failure("canvas-unavailable", "")]);
    const env = {} as ImageEnv;
    const processImage = vi.fn(async () => ({ ok: true as const, value: processed(2, 2) }));
    const load: LoadFallback = async () => ({
      pageEnv: () => env,
      processImage: processImage as unknown as Awaited<ReturnType<LoadFallback>>["processImage"],
    });
    const client = createImageClient<null, never>(worker.client, plan, load);
    expect(await client.process(job)).toMatchObject({ ok: true, value: { width: 2 } });
    expect(await client.process(job)).toMatchObject({ ok: true });
    expect(worker.calls).toEqual(["process"]);
    expect(processImage).toHaveBeenCalledTimes(2);
  });

  it("turns a fallback that throws into a failure, never a rejection", async () => {
    const worker = fakeWorker([failure("canvas-unavailable", "")]);
    const load: LoadFallback = () => Promise.reject(new Error("offline"));
    const client = createImageClient<null, never>(worker.client, plan, load);
    expect(await client.process(job)).toMatchObject({ ok: false, code: "internal-error" });
  });
});
