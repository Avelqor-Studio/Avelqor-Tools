// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DeferredFixture from "./DeferredFixture.svelte";

// Mounted without server markup (unit tests, a failed hydration), a part renders in place at once,
// inside the same wrapper as on the page. The hydration path runs in the browser e2e tests
// (tests/e2e/deferred-hydration.spec.ts); the queue in deferred-queue.test.ts.
describe("Deferred (mounted)", () => {
  let target: HTMLElement;
  let component: ReturnType<typeof mount>;

  beforeEach(() => {
    vi.useFakeTimers();
    target = document.createElement("div");
    document.body.append(target);
    component = mount(DeferredFixture, { target });
    flushSync();
  });

  afterEach(() => {
    void unmount(component);
    target.remove();
    vi.useRealTimers();
  });

  it("renders the children in place in a .deferred wrapper, with no task queued", () => {
    const part = target.querySelector(".deferred");
    expect(part?.querySelector("button")?.textContent).toBe("Add 0");
    expect(part?.querySelector("label")?.textContent).toContain("Inside");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads and writes the island's state from inside the part", () => {
    target.querySelector("button")?.click();
    flushSync();
    expect(target.querySelector("[data-outside]")?.textContent).toBe("1");
    expect(target.querySelector("button")?.textContent).toBe("Add 1");
  });
});
