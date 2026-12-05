// The tool island's current state, shared with the next-step card's link island on the same page
//. Islands on a page share this module instance, so nothing is put on `window`.
// The card turns it into a link only through nextStepHref, which drops the sensitive fields.
import type { ToolMeta } from "../../tools/types";

type Source = Pick<ToolMeta, "nextStep" | "sensitiveKeys">;

export interface PublishedToolState {
  /** The tool whose island published the state. */
  readonly tool: Source;
  readonly state: Readonly<Record<string, unknown>>;
}

type Listener = (published: PublishedToolState) => void;

let current: PublishedToolState | null = null;
const listeners = new Set<Listener>();

/** Called by the tool island on every state change. Stores a frozen copy of `state`. */
export function publishToolState(tool: Source, state: Readonly<Record<string, unknown>>): void {
  current = Object.freeze({ tool, state: Object.freeze({ ...state }) });
  for (const listener of listeners) listener(current);
}

/**
 * Calls `listener` with the latest state, now if there is one, then on every publish. Returns
 * the cleanup, for the island's `$effect` to run when it is destroyed.
 */
export function subscribeToolState(listener: Listener): () => void {
  listeners.add(listener);
  if (current) listener(current);
  return () => {
    listeners.delete(listener);
  };
}
