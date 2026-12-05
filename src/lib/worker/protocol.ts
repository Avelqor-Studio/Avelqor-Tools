// Typed messages between a tool's main thread and its Worker, and `serve`, the Worker side
//. The main-thread side is `createWorkerClient` in client.ts.
// A job never throws across the boundary: every outcome, failures included, is a message.

/** Failure codes every operation can return, besides its own. */
export type CommonCode =
  | "cancelled"
  | "internal-error"
  | "out-of-memory"
  | "worker-crashed"
  | "worker-unavailable";

export interface Failure<Code extends string> {
  readonly ok: false;
  readonly code: Code | CommonCode;
  readonly detail: string;
}

/** Same shape as the metadata strippers' results: `ok` decides, failures carry a code. */
export type Outcome<Value, Code extends string> =
  | { readonly ok: true; readonly value: Value }
  | Failure<Code>;

/** One operation a Worker serves: its input, success value and own failure codes. */
interface OpSpec {
  readonly input: unknown;
  readonly output: unknown;
  readonly code: string;
}

/** A tool's operations by name, e.g. `{ strip: { input: …; output: …; code: StripCode } }`. */
export type OpMap<M> = { readonly [K in keyof M]: OpSpec };

export type OpName<M> = keyof M & string;

export type OpOutcome<M extends OpMap<M>, K extends OpName<M>> = Outcome<
  M[K]["output"],
  M[K]["code"]
>;

export type ToWorker<M extends OpMap<M>> =
  | {
      [K in OpName<M>]: {
        readonly type: "run";
        readonly id: number;
        readonly op: K;
        readonly input: M[K]["input"];
      };
    }[OpName<M>]
  | { readonly type: "cancel"; readonly id: number };

export type FromWorker =
  /** Posted once the Worker's module has loaded: an `error` event before it means it never ran. */
  | { readonly type: "ready" }
  | {
      readonly type: "progress";
      readonly id: number;
      readonly done: number;
      readonly total: number;
    }
  | { readonly type: "result"; readonly id: number; readonly outcome: Outcome<unknown, string> }
  /** An error outside any job (a stray rejection): the client treats the Worker as crashed. */
  | { readonly type: "fatal"; readonly detail: string };

interface HandlerContext {
  /** Aborted when the main thread cancels the job. Check it between steps. */
  readonly signal: AbortSignal;
  progress(done: number, total: number): void;
}

interface Reply<Value, Code extends string> {
  readonly outcome: Outcome<Value, Code>;
  /** Buffers moved to the main thread instead of copied, e.g. an output `ArrayBuffer`. */
  readonly transfer?: readonly Transferable[];
}

export type Handlers<M extends OpMap<M>> = {
  readonly [K in OpName<M>]: (
    input: M[K]["input"],
    context: HandlerContext,
  ) => Reply<M[K]["output"], M[K]["code"]> | Promise<Reply<M[K]["output"], M[K]["code"]>>;
};

/** The parts of a DedicatedWorkerGlobalScope that `serve` uses. */
export interface WorkerScope {
  postMessage(message: FromWorker, transfer: Transferable[]): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  addEventListener(type: "error" | "unhandledrejection", listener: (event: Event) => void): void;
}

export function failure<Code extends string>(
  code: Code | CommonCode,
  detail: string,
): Failure<Code> {
  return { ok: false, code, detail };
}

export const cancelled = (): Failure<never> => failure<never>("cancelled", "Cancelled.");

// V8 "Array buffer allocation failed", WebKit "Out of memory", Firefox "out of memory": a RangeError
// (Firefox: InternalError) whose message names memory or allocation. A heuristic: other
// RangeErrors (stack overflow, invalid length) stay internal errors.
const MEMORY_MESSAGE = /memory|alloc/i;

/** Turns anything thrown into a failure. `out-of-memory` when it looks like an allocation failure. */
export function toFailure(error: unknown): Failure<never> {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const allocation =
    error instanceof Error &&
    (error instanceof RangeError || error.name === "InternalError") &&
    MEMORY_MESSAGE.test(error.message);
  return failure<never>(allocation ? "out-of-memory" : "internal-error", detail);
}

/**
 * Serves `handlers` in a Worker. A handler that throws or rejects becomes a failure result, an
 * unknown operation an `internal-error`, a cancelled job a `cancelled` result (its value and
 * transfers dropped), and a result that can't be posted (not cloneable) an `internal-error`.
 * Errors outside a job are reported as `fatal`.
 */
export function serve<M extends OpMap<M>>(
  handlers: Handlers<M>,
  scope: WorkerScope = globalThis as unknown as WorkerScope,
): void {
  const jobs = new Map<number, AbortController>();
  const post = (message: FromWorker, transfer: readonly Transferable[] = []) =>
    scope.postMessage(message, [...transfer]);

  async function run(id: number, op: string, input: unknown): Promise<void> {
    const controller = new AbortController();
    jobs.set(id, controller);
    const { signal } = controller;
    let reply: Reply<unknown, string>;
    try {
      const handler = (handlers as Record<string, Handlers<M>[OpName<M>] | undefined>)[op];
      if (typeof handler !== "function") {
        reply = { outcome: failure("internal-error", `Unknown operation "${op}".`) };
      } else {
        reply = await handler(input as never, {
          signal,
          progress: (done, total) => {
            if (!signal.aborted) post({ type: "progress", id, done, total });
          },
        });
      }
    } catch (error) {
      reply = { outcome: toFailure(error) };
    } finally {
      jobs.delete(id);
    }
    if (signal.aborted) reply = { outcome: cancelled() };
    try {
      post({ type: "result", id, outcome: reply.outcome }, reply.transfer);
    } catch (error) {
      post({ type: "result", id, outcome: toFailure(error) });
    }
  }

  scope.addEventListener("message", (event) => {
    const message = event.data as ToWorker<M>;
    if (message.type === "cancel") jobs.get(message.id)?.abort();
    else void run(message.id, message.op, message.input);
  });
  const fatal = (event: Event, reason: unknown) => {
    event.preventDefault();
    post({ type: "fatal", detail: toFailure(reason).detail });
  };
  scope.addEventListener("error", (event) => {
    const { error, message } = event as ErrorEvent;
    fatal(event, error ?? message);
  });
  scope.addEventListener("unhandledrejection", (event) =>
    fatal(event, (event as PromiseRejectionEvent).reason),
  );
  post({ type: "ready" });
}
