// Deferred hydration (TBT). An island hydrates its root first; each part wrapped in
// <Deferred> hydrates afterwards as a root of its own, one task per part, in page order (a part
// inside a part joins the queue when its outer part hydrates); then the island's after-hydration
// steps run (afterHydration), one task each. On Lighthouse's throttled phone CPU no task of the
// island is then long enough to block, where one task for the whole island was.
// The island keeps Astro's `ssr` attribute until the last step has run, so "not [ssr]" still means
// that every control of the island responds.

type Step = () => void;

const parts: Step[] = [];
const after: Step[] = [];
const islands = new Set<Element>();
let scheduled = false;

function run(): void {
  scheduled = false;
  const step = parts.shift() ?? after.shift();
  if (!step) {
    for (const island of islands) island.removeAttribute("ssr");
    islands.clear();
    return;
  }
  try {
    step();
  } finally {
    schedule();
  }
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  setTimeout(run, 0);
}

function drop(queue: Step[], step: Step): void {
  const index = queue.indexOf(step);
  if (index !== -1) queue.splice(index, 1);
}

/**
 * Queues the hydration of one deferred part, `element` being its server-rendered wrapper inside an
 * island. Astro removes the island's `ssr` attribute once the island's root has hydrated and then
 * fires `astro:hydrate`; it is set again there and removed when the queue is empty.
 * Returns a function that drops the step if it has not run yet.
 *
 * Order this relies on: Deferred calls this from onMount while the island's root hydrates,
 * so the listener is in place before Astro dispatches `astro:hydrate`. Svelte runs mount effects in
 * a microtask queued during hydrate(), which runs before the renderer's promise that Astro awaits
 * settles. deferred-order.test.ts pins it through @astrojs/svelte's client renderer.
 * Nested islands (an island inside another island's slot) are not supported: `closest()` takes the
 * innermost island, whose `astro:hydrate` may fire before or after the outer one's, so a part's
 * `ssr` bookkeeping would follow the wrong island. No page nests islands.
 */
export function deferPart(element: Element, step: Step): () => void {
  const island = element.closest("astro-island");
  if (island && !islands.has(island)) {
    islands.add(island);
    island.addEventListener("astro:hydrate", () => island.setAttribute("ssr", ""), { once: true });
  }
  parts.push(step);
  schedule();
  return () => drop(parts, step);
}

/**
 * Runs `step` in a task of its own: in an island, after every deferred part has hydrated, so the
 * parts hydrate against the same values as their server render (the browser locale and a shared
 * link come after). `element` is any element of the component. Outside an island (a component
 * mounted without server markup, as in unit tests) there are no parts and the step runs in the
 * next task. Returns a function that drops the step if it has not run yet.
 */
export function afterHydration(element: Element, step: Step): () => void {
  if (!element.closest("astro-island")) {
    const timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }
  after.push(step);
  schedule();
  return () => drop(after, step);
}
