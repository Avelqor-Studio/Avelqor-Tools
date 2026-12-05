// Main-thread side of the Worker protocol (protocol.ts). The Worker starts on the
// first `run`, never on page load, and a crashed Worker is replaced on the next `run`,
// so one failing file can't stop a batch.
import {
  cancelled,
  type FromWorker,
  failure,
  type OpMap,
  type OpName,
  type OpOutcome,
  type Outcome,
  type ToWorker,
} from "./protocol";

/** The parts of a Worker the client uses (a fake in unit tests). */
export interface WorkerLike {
  postMessage(message: unknown, transfer: Transferable[]): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  addEventListener(type: "error" | "messageerror", listener: (event: Event) => void): void;
  terminate(): void;
}

interface RunOptions {
  /**
   * Buffers moved to the Worker instead of copied; they are detached (length 0) here afterwards.
   * Blobs and Files need no transfer: they reach the Worker without copying their bytes.
   */
  readonly transfer?: readonly Transferable[] | undefined;
  /** Aborting resolves the job as `cancelled` at once and asks the Worker to stop it. */
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((done: number, total: number) => void) | undefined;
}

export interface WorkerClient<M extends OpMap<M>> {
  /** Never rejects: Worker load failures, crashes and cancels are failure outcomes. */
  run<K extends OpName<M>>(
    op: K,
    input: M[K]["input"],
    options?: RunOptions,
  ): Promise<OpOutcome<M, K>>;
  /** Stops the Worker now (pending jobs resolve `cancelled`); the next `run` starts a new one. */
  terminate(): void;
}

interface Pending {
  readonly resolve: (outcome: Outcome<unknown, string>) => void;
  readonly onProgress: RunOptions["onProgress"];
  readonly cleanup: () => void;
}

/**
 * `factory` must contain the `new Worker(new URL("./worker.ts", import.meta.url), { type:
 * "module" })` expression itself: Vite only bundles a Worker written exactly like that.
 */
export function createWorkerClient<M extends OpMap<M>>(factory: () => WorkerLike): WorkerClient<M> {
  const pending = new Map<number, Pending>();
  let worker: WorkerLike | null = null;
  let ready = false;
  let nextId = 1;

  function settle(id: number, outcome: Outcome<unknown, string>): void {
    const job = pending.get(id);
    if (!job) return;
    pending.delete(id);
    job.cleanup();
    job.resolve(outcome);
  }

  function settleAll(outcome: Outcome<unknown, string>): void {
    for (const id of [...pending.keys()]) settle(id, outcome);
  }

  function stop(): void {
    worker?.terminate();
    worker = null;
    ready = false;
  }

  function crash(detail: string): void {
    const code = ready ? "worker-crashed" : "worker-unavailable";
    stop();
    settleAll(failure(code, detail));
  }

  function start(): WorkerLike {
    const created = factory();
    created.addEventListener("message", (event) => {
      if (created !== worker) return;
      const message = event.data as FromWorker;
      if (message.type === "ready") ready = true;
      else if (message.type === "progress")
        pending.get(message.id)?.onProgress?.(message.done, message.total);
      else if (message.type === "result") settle(message.id, message.outcome);
      else crash(message.detail);
    });
    created.addEventListener("error", (event) => {
      if (created !== worker) return;
      event.preventDefault();
      crash((event as ErrorEvent).message || "The worker failed.");
    });
    created.addEventListener("messageerror", () => {
      if (created === worker) crash("A worker message could not be read.");
    });
    return created;
  }

  function run<K extends OpName<M>>(
    op: K,
    input: M[K]["input"],
    options: RunOptions = {},
  ): Promise<OpOutcome<M, K>> {
    const { signal, onProgress, transfer = [] } = options;
    return new Promise<Outcome<unknown, string>>((resolve) => {
      if (signal?.aborted) return resolve(cancelled());
      let target: WorkerLike;
      try {
        worker ??= start();
        target = worker;
      } catch (error) {
        stop();
        return resolve(failure("worker-unavailable", String(error)));
      }
      const id = nextId++;
      const onAbort = () => {
        settle(id, cancelled());
        if (target === worker) target.postMessage({ type: "cancel", id } satisfies ToWorker<M>, []);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      pending.set(id, {
        resolve,
        onProgress,
        cleanup: () => signal?.removeEventListener("abort", onAbort),
      });
      try {
        target.postMessage({ type: "run", id, op, input } as ToWorker<M>, [...transfer]);
      } catch (error) {
        // DataCloneError: the input can't be sent (e.g. holds a function, or a detached buffer).
        settle(id, failure("internal-error", String(error)));
      }
    }) as Promise<OpOutcome<M, K>>;
  }

  return {
    run,
    terminate() {
      stop();
      settleAll(failure("cancelled", "The worker was stopped."));
    },
  };
}
