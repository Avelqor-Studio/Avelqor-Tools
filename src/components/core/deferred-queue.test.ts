// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterHydration, deferPart } from "./deferred-queue";

/** An island as Astro renders it before hydration, with one element per part. */
function island(parts: number): { island: HTMLElement; elements: HTMLElement[] } {
  const el = document.createElement("astro-island");
  el.setAttribute("ssr", "");
  const elements = Array.from({ length: parts + 1 }, () =>
    el.appendChild(document.createElement("div")),
  );
  document.body.append(el);
  return { island: el, elements };
}

/** What Astro does once the island's root has hydrated. */
function astroHydrated(el: HTMLElement): void {
  el.removeAttribute("ssr");
  el.dispatchEvent(new CustomEvent("astro:hydrate"));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("deferPart and afterHydration", () => {
  it("runs one part per task in page order, a part's own parts next, then the after steps", () => {
    const { elements } = island(3);
    const [a, b, c, root] = elements as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    const ran: string[] = [];
    deferPart(a, () => ran.push("a"));
    deferPart(b, () => {
      ran.push("b");
      deferPart(c, () => ran.push("b.c"));
    });
    afterHydration(root, () => ran.push("after"));
    expect(ran).toEqual([]);
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual(["a"]);
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual(["a", "b"]);
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual(["a", "b", "b.c"]);
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual(["a", "b", "b.c", "after"]);
  });

  it("keeps the island [ssr] until the last step has run", () => {
    const { island: el, elements } = island(1);
    const [part, root] = elements as [HTMLElement, HTMLElement];
    deferPart(part, () => {});
    afterHydration(root, () => {});
    astroHydrated(el);
    expect(el.hasAttribute("ssr")).toBe(true);
    vi.advanceTimersToNextTimer();
    vi.advanceTimersToNextTimer();
    expect(el.hasAttribute("ssr")).toBe(true);
    vi.advanceTimersToNextTimer();
    expect(el.hasAttribute("ssr")).toBe(false);
  });

  it("drops a cancelled step and goes on after a step that throws", () => {
    const { island: el, elements } = island(2);
    const [a, b, root] = elements as [HTMLElement, HTMLElement, HTMLElement];
    const ran: string[] = [];
    deferPart(a, () => {
      throw new Error("part failed");
    });
    const cancel = deferPart(b, () => ran.push("b"));
    afterHydration(root, () => ran.push("after"));
    astroHydrated(el);
    cancel();
    expect(() => vi.advanceTimersToNextTimer()).toThrow("part failed");
    vi.advanceTimersToNextTimer();
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual(["after"]);
    expect(el.hasAttribute("ssr")).toBe(false);
  });

  it("outside an island runs the after step in the next task, or not at all once cancelled", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const ran: string[] = [];
    afterHydration(element, () => ran.push("first"));
    const cancel = afterHydration(element, () => ran.push("second"));
    cancel();
    expect(ran).toEqual([]);
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual(["first"]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
