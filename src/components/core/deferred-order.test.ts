// @vitest-environment happy-dom
import svelteRenderer from "@astrojs/svelte/client.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import DeferredOrderFixture from "./DeferredOrderFixture.svelte";

// The queue (deferred-queue.ts) registers its astro:hydrate listener from the island root's
// onMount, through Deferred's onMount. Astro awaits the Svelte renderer's promise, then removes
// `ssr` and dispatches astro:hydrate; the listener must be in place by then, or `ssr` would go
// before the parts have hydrated. Svelte runs mount effects in a microtask queued during
// hydrate()/mount(), which runs before the renderer's promise settles. This pins that order for
// the versions of svelte and @astrojs/svelte in use (a bump of either runs the deferred-hydration
// e2e in all three browsers).
describe("deferred hydration and Astro's island order", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("runs the root's onMount before Astro dispatches astro:hydrate", async () => {
    vi.useFakeTimers();
    const island = document.createElement("astro-island");
    island.setAttribute("ssr", "");
    document.body.append(island);
    const onpart = vi.fn();

    // What astro-island does: await the renderer, then remove `ssr` and fire astro:hydrate.
    await svelteRenderer(island)(DeferredOrderFixture, { onpart }, {}, { client: "only" });
    island.removeAttribute("ssr");
    island.dispatchEvent(new CustomEvent("astro:hydrate"));

    // The queue's listener ran: `ssr` is back until the queued part (and any later step) ran.
    expect(island.hasAttribute("ssr")).toBe(true);
    expect(onpart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(onpart).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(island.hasAttribute("ssr")).toBe(false);
  });
});
