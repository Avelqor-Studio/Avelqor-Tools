import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextStep } from "../../tools/types";
import { nextStepHref } from "./index";

// Module state is per page; a fresh module per test keeps tests independent.
let channel: typeof import("./tool-state");
beforeEach(async () => {
  vi.resetModules();
  channel = await import("./tool-state");
});

const nextStep: NextStep = {
  to: "target",
  map: (state) => ({ p: String(state["amount"]), w: String(state["password"] ?? "") }),
};
const tool = { nextStep, sensitiveKeys: ["password"] };

describe("tool state channel", () => {
  it("sends each publish to subscribers, and the latest one to late subscribers", () => {
    const early = vi.fn();
    channel.subscribeToolState(early);
    expect(early).not.toHaveBeenCalled();
    channel.publishToolState(tool, { amount: 1 });
    channel.publishToolState(tool, { amount: 2 });
    expect(early.mock.calls.map(([published]) => published.state)).toEqual([
      { amount: 1 },
      { amount: 2 },
    ]);
    const late = vi.fn();
    channel.subscribeToolState(late);
    expect(late).toHaveBeenCalledExactlyOnceWith({ tool, state: { amount: 2 } });
  });

  it("stores a frozen copy of the state", () => {
    const state: Record<string, unknown> = { amount: 1 };
    channel.publishToolState(tool, state);
    state["amount"] = 99;
    const listener = vi.fn();
    channel.subscribeToolState(listener);
    const published = listener.mock.calls[0]?.[0];
    expect(published.state).toEqual({ amount: 1 });
    expect(Object.isFrozen(published)).toBe(true);
    expect(Object.isFrozen(published.state)).toBe(true);
  });

  it("stops calling a listener after its cleanup ran", () => {
    const listener = vi.fn();
    const cleanup = channel.subscribeToolState(listener);
    cleanup();
    channel.publishToolState(tool, { amount: 1 });
    expect(listener).not.toHaveBeenCalled();
  });

  it("never puts anything on the global object", () => {
    const before = Object.keys(globalThis);
    channel.subscribeToolState(() => {});
    channel.publishToolState(tool, { amount: 1 });
    expect(Object.keys(globalThis)).toEqual(before);
  });

  it("gives the card a state whose sensitive fields nextStepHref drops", () => {
    let href = "";
    channel.subscribeToolState((published) => {
      if (published.tool.nextStep) {
        href = nextStepHref(
          "/target/",
          published.tool.nextStep,
          published.state,
          published.tool.sensitiveKeys,
        );
      }
    });
    channel.publishToolState(tool, { amount: 5, password: "hunter2" });
    expect(href).toBe("/target/#v=1&p=5");
    expect(href).not.toContain("hunter2");
  });
});
