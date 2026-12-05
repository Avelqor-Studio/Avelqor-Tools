/// <reference types="node" />
import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkerClient, type WorkerLike } from "./client";
import { type FromWorker, serve, type WorkerScope } from "./protocol";

interface Ops {
  readonly echo: { readonly input: string; readonly output: string; readonly code: "empty" };
  readonly sum: {
    readonly input: ArrayBuffer;
    readonly output: number;
    readonly code: never;
  };
}

/** A Worker the test drives by hand: inspect posts, deliver messages and errors. */
class FakeWorker implements WorkerLike {
  readonly posted: { message: unknown; transfer: Transferable[] }[] = [];
  readonly listeners = new Map<string, ((event: Event) => void)[]>();
  terminated = false;
  throwOnPost: Error | null = null;

  postMessage(message: unknown, transfer: Transferable[]): void {
    if (this.throwOnPost) throw this.throwOnPost;
    this.posted.push({ message, transfer });
  }
  addEventListener(type: string, listener: (event: never) => void): void {
    this.listeners.set(type, [
      ...(this.listeners.get(type) ?? []),
      listener as (event: Event) => void,
    ]);
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  reply(message: FromWorker): void {
    this.emit("message", { data: message } as unknown as Event);
  }
  error(message: string): Event {
    const event = Object.assign(new Event("error", { cancelable: true }), { message });
    this.emit("error", event);
    return event;
  }
  runIds(): number[] {
    return this.posted.flatMap(({ message }) => {
      const m = message as { type: string; id: number };
      return m.type === "run" ? [m.id] : [];
    });
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const factory = vi.fn(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  return { client: createWorkerClient<Ops>(factory), factory, workers };
}

describe("createWorkerClient", () => {
  it("starts no Worker until the first run, then reuses it", async () => {
    const { client, factory, workers } = setup();
    expect(factory).not.toHaveBeenCalled();
    const first = client.run("echo", "a");
    const second = client.run("echo", "b");
    expect(factory).toHaveBeenCalledTimes(1);
    const [worker] = workers as [FakeWorker];
    worker.reply({ type: "ready" });
    const [a, b] = worker.runIds() as [number, number];
    worker.reply({ type: "result", id: b, outcome: { ok: true, value: "B" } });
    worker.reply({ type: "result", id: a, outcome: { ok: false, code: "empty", detail: "" } });
    expect(await first).toEqual({ ok: false, code: "empty", detail: "" });
    expect(await second).toEqual({ ok: true, value: "B" });
  });

  it("passes the transfer list and reports progress for its own job only", async () => {
    const { client, workers } = setup();
    const buffer = new ArrayBuffer(4);
    const progress = vi.fn();
    const job = client.run("sum", buffer, { transfer: [buffer], onProgress: progress });
    const [worker] = workers as [FakeWorker];
    expect(worker.posted[0]?.transfer).toEqual([buffer]);
    const [id] = worker.runIds() as [number];
    worker.reply({ type: "progress", id: id + 1, done: 9, total: 9 });
    worker.reply({ type: "progress", id, done: 1, total: 2 });
    worker.reply({ type: "result", id, outcome: { ok: true, value: 10 } });
    expect(await job).toEqual({ ok: true, value: 10 });
    expect(progress.mock.calls).toEqual([[1, 2]]);
  });

  it("resolves cancelled without posting when the signal is already aborted", async () => {
    const { client, factory } = setup();
    const signal = AbortSignal.abort();
    expect(await client.run("echo", "a", { signal })).toMatchObject({ code: "cancelled" });
    expect(factory).not.toHaveBeenCalled();
  });

  it("resolves cancelled at once on abort, tells the Worker, and ignores the late result", async () => {
    const { client, workers } = setup();
    const controller = new AbortController();
    const job = client.run("echo", "a", { signal: controller.signal });
    const [worker] = workers as [FakeWorker];
    const [id] = worker.runIds() as [number];
    controller.abort();
    expect(await job).toEqual({ ok: false, code: "cancelled", detail: "Cancelled." });
    expect(worker.posted.at(-1)?.message).toEqual({ type: "cancel", id });
    worker.reply({ type: "result", id, outcome: { ok: true, value: "A" } });
    const next = client.run("echo", "b");
    worker.reply({ type: "result", id: id + 1, outcome: { ok: true, value: "B" } });
    expect(await next).toEqual({ ok: true, value: "B" });
  });

  it("fails every pending job with worker-crashed and starts a new Worker next time", async () => {
    const { client, factory, workers } = setup();
    const a = client.run("echo", "a");
    const b = client.run("echo", "b");
    const [first] = workers as [FakeWorker];
    first.reply({ type: "ready" });
    const event = first.error("Out of memory");
    expect(event.defaultPrevented).toBe(true);
    expect(first.terminated).toBe(true);
    expect(await a).toEqual({ ok: false, code: "worker-crashed", detail: "Out of memory" });
    expect(await b).toMatchObject({ code: "worker-crashed" });

    const c = client.run("echo", "c");
    expect(factory).toHaveBeenCalledTimes(2);
    const second = workers[1] as FakeWorker;
    first.reply({ type: "result", id: 1, outcome: { ok: true, value: "stale" } });
    second.reply({
      type: "result",
      id: second.runIds()[0] as number,
      outcome: { ok: true, value: "C" },
    });
    expect(await c).toEqual({ ok: true, value: "C" });
  });

  it("treats an error before ready as worker-unavailable (module failed to load or was blocked)", async () => {
    const { client, workers } = setup();
    const job = client.run("echo", "a");
    (workers[0] as FakeWorker).error("");
    expect(await job).toEqual({
      ok: false,
      code: "worker-unavailable",
      detail: "The worker failed.",
    });
  });

  it("treats a fatal message or a messageerror as a crash", async () => {
    const { client, workers } = setup();
    const a = client.run("echo", "a");
    const first = workers[0] as FakeWorker;
    first.reply({ type: "ready" });
    first.reply({ type: "fatal", detail: "stray" });
    expect(await a).toEqual({ ok: false, code: "worker-crashed", detail: "stray" });
    const b = client.run("echo", "b");
    const second = workers[1] as FakeWorker;
    second.reply({ type: "ready" });
    second.emit("messageerror", new Event("messageerror"));
    expect(await b).toMatchObject({ code: "worker-crashed" });
  });

  it("reports a Worker that can't be constructed as worker-unavailable", async () => {
    const client = createWorkerClient<Ops>(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(await client.run("echo", "a")).toEqual({
      ok: false,
      code: "worker-unavailable",
      detail: "SecurityError: blocked",
    });
  });

  it("reports input that can't be posted as internal-error", async () => {
    const { client, workers } = setup();
    void client.run("echo", "warm-up");
    (workers[0] as FakeWorker).throwOnPost = new DOMException("no", "DataCloneError");
    expect(await client.run("echo", "a")).toEqual({
      ok: false,
      code: "internal-error",
      detail: "DataCloneError: no",
    });
  });

  it("terminate stops the Worker and cancels pending jobs", async () => {
    const { client, workers } = setup();
    const job = client.run("echo", "a");
    client.terminate();
    expect((workers[0] as FakeWorker).terminated).toBe(true);
    expect(await job).toMatchObject({ code: "cancelled" });
  });
});

describe("client and serve over a real MessageChannel", () => {
  const ports: MessagePort[] = [];
  afterEach(() => {
    for (const port of ports.splice(0)) port.close();
  });

  it("round-trips a transferred buffer and a typed failure", async () => {
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    const scope: WorkerScope = {
      postMessage: (message, transfer) => port2.postMessage(message, transfer as never),
      addEventListener: (type: string, listener: (event: never) => void) => {
        if (type === "message") port2.addEventListener("message", listener as never);
      },
    };
    serve<Ops>(
      {
        echo: (input) => ({
          outcome: input ? { ok: true, value: input } : { ok: false, code: "empty", detail: "" },
        }),
        sum: (buffer) => ({
          outcome: { ok: true, value: new Uint8Array(buffer).reduce((s, b) => s + b, 0) },
        }),
      },
      scope,
    );
    port2.start();
    const worker: WorkerLike = {
      postMessage: (message, transfer) => port1.postMessage(message, transfer as never),
      addEventListener: (type: string, listener: (event: never) => void) => {
        if (type === "message") port1.addEventListener("message", listener as never);
      },
      terminate: () => port1.close(),
    };
    port1.start();
    const client = createWorkerClient<Ops>(() => worker);
    const buffer = new Uint8Array([1, 2, 3, 4]).buffer;
    expect(await client.run("sum", buffer, { transfer: [buffer] })).toEqual({
      ok: true,
      value: 10,
    });
    expect(buffer.byteLength).toBe(0);
    expect(await client.run("echo", "")).toEqual({ ok: false, code: "empty", detail: "" });
  });
});
