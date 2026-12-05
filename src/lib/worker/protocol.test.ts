import { describe, expect, it, vi } from "vitest";
import {
  type FromWorker,
  type Handlers,
  serve,
  type ToWorker,
  toFailure,
  type WorkerScope,
} from "./protocol";

interface Ops {
  readonly echo: { readonly input: string; readonly output: string; readonly code: "empty" };
  readonly bytes: {
    readonly input: number;
    readonly output: ArrayBuffer;
    readonly code: never;
  };
}

/** A fake DedicatedWorkerGlobalScope: records posts, lets the test deliver messages and errors. */
function fakeScope() {
  const posted: { message: FromWorker; transfer: Transferable[] }[] = [];
  const listeners = new Map<string, ((event: Event) => void)[]>();
  let failNextPost: Error | null = null;
  const scope: WorkerScope = {
    postMessage(message, transfer) {
      if (failNextPost) {
        const error = failNextPost;
        failNextPost = null;
        throw error;
      }
      posted.push({ message, transfer });
    },
    addEventListener(type: string, listener: (event: never) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener as (event: Event) => void]);
    },
  };
  const emit = (type: string, event: Event) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  return {
    scope,
    posted,
    send: (message: ToWorker<Ops>) => emit("message", { data: message } as unknown as Event),
    emit,
    failNextPost: (error: Error) => {
      failNextPost = error;
    },
    results: () => posted.flatMap(({ message }) => (message.type === "result" ? [message] : [])),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function start(handlers: Handlers<Ops>) {
  const fake = fakeScope();
  serve(handlers, fake.scope);
  return fake;
}

const echo: Handlers<Ops>["echo"] = (input) => ({
  outcome: input
    ? { ok: true, value: input.toUpperCase() }
    : { ok: false, code: "empty", detail: "" },
});
const bytes: Handlers<Ops>["bytes"] = (size) => {
  const buffer = new ArrayBuffer(size);
  return { outcome: { ok: true, value: buffer }, transfer: [buffer] };
};

describe("serve", () => {
  it("posts ready once loaded", () => {
    const fake = start({ echo, bytes });
    expect(fake.posted.map(({ message }) => message)).toEqual([{ type: "ready" }]);
  });

  it("posts each job's outcome under its id, own failure codes included", async () => {
    const fake = start({ echo, bytes });
    fake.send({ type: "run", id: 1, op: "echo", input: "abc" });
    fake.send({ type: "run", id: 2, op: "echo", input: "" });
    await flush();
    expect(fake.results()).toEqual([
      { type: "result", id: 1, outcome: { ok: true, value: "ABC" } },
      { type: "result", id: 2, outcome: { ok: false, code: "empty", detail: "" } },
    ]);
  });

  it("passes a handler's transfer list with its result", async () => {
    const fake = start({ echo, bytes });
    fake.send({ type: "run", id: 7, op: "bytes", input: 16 });
    await flush();
    const posted = fake.posted.find(({ message }) => message.type === "result");
    const transfer = posted?.transfer ?? [];
    expect(transfer).toHaveLength(1);
    expect((transfer[0] as ArrayBuffer).byteLength).toBe(16);
  });

  it("forwards progress until the job is cancelled", async () => {
    let release = () => {};
    const fake = start({
      bytes,
      echo: async (input, { progress, signal }) => {
        progress(1, 2);
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        progress(2, 2);
        return { outcome: { ok: true, value: signal.aborted ? "late" : input } };
      },
    });
    fake.send({ type: "run", id: 3, op: "echo", input: "x" });
    await flush();
    fake.send({ type: "cancel", id: 3 });
    release();
    await flush();
    const messages = fake.posted.map(({ message }) => message).slice(1);
    expect(messages).toEqual([
      { type: "progress", id: 3, done: 1, total: 2 },
      { type: "result", id: 3, outcome: { ok: false, code: "cancelled", detail: "Cancelled." } },
    ]);
  });

  it("turns a throwing or rejecting handler into a failure, never an uncaught error", async () => {
    const fake = start({
      bytes: () => {
        throw "plain string";
      },
      echo: async () => {
        throw new TypeError("broken");
      },
    });
    fake.send({ type: "run", id: 1, op: "echo", input: "a" });
    fake.send({ type: "run", id: 2, op: "bytes", input: 1 });
    await flush();
    const byId = Object.fromEntries(fake.results().map(({ id, outcome }) => [id, outcome]));
    expect(byId).toEqual({
      1: { ok: false, code: "internal-error", detail: "TypeError: broken" },
      2: { ok: false, code: "internal-error", detail: "plain string" },
    });
  });

  it("answers an unknown operation with internal-error", async () => {
    const fake = start({ echo, bytes });
    fake.send({ type: "run", id: 1, op: "nope" as "echo", input: "a" });
    await flush();
    expect(fake.results()[0]?.outcome).toMatchObject({ ok: false, code: "internal-error" });
  });

  it("reports a result that can't be posted (DataCloneError) as internal-error", async () => {
    const fake = start({ echo, bytes });
    fake.failNextPost(new DOMException("could not be cloned", "DataCloneError"));
    fake.send({ type: "run", id: 4, op: "echo", input: "a" });
    await flush();
    expect(fake.results()).toEqual([
      {
        type: "result",
        id: 4,
        outcome: {
          ok: false,
          code: "internal-error",
          detail: "DataCloneError: could not be cloned",
        },
      },
    ]);
  });

  it("reports errors outside any job as fatal and stops them from propagating", () => {
    const fake = start({ echo, bytes });
    const error = new Event("error") as ErrorEvent;
    Object.assign(error, { error: new Error("stray"), message: "stray" });
    const preventDefault = vi.spyOn(error, "preventDefault");
    fake.emit("error", error);
    const rejection = Object.assign(new Event("unhandledrejection"), { reason: "lost" });
    fake.emit("unhandledrejection", rejection);
    expect(preventDefault).toHaveBeenCalled();
    expect(fake.posted.map(({ message }) => message).slice(1)).toEqual([
      { type: "fatal", detail: "Error: stray" },
      { type: "fatal", detail: "lost" },
    ]);
  });
});

describe("toFailure", () => {
  it("maps allocation failures to out-of-memory", () => {
    expect(toFailure(new RangeError("Array buffer allocation failed")).code).toBe("out-of-memory");
    expect(toFailure(new RangeError("Out of memory")).code).toBe("out-of-memory");
    const firefox = Object.assign(new Error("out of memory"), { name: "InternalError" });
    expect(toFailure(firefox).code).toBe("out-of-memory");
  });

  it("keeps other errors, RangeErrors included, as internal-error", () => {
    expect(toFailure(new RangeError("Maximum call stack size exceeded")).code).toBe(
      "internal-error",
    );
    expect(toFailure(new Error("memory card missing")).code).toBe("internal-error");
    expect(toFailure(undefined)).toEqual({
      ok: false,
      code: "internal-error",
      detail: "undefined",
    });
  });
});
