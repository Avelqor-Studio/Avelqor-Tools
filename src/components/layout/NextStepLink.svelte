<script lang="ts">
  // The next-step card's link. Server-rendered with the plain target path, so it
  // works without JS; once hydrated it follows the tool island's state, mapped by nextStepHref
  // (which drops sensitive fields). Only the href changes, never the text or the size.
  import { nextStepHref, type PublishedToolState, subscribeToolState } from "../../lib/url-state";

  interface Props {
    /** Root-relative path of the target tool. */
    path: string;
    label: string;
  }

  const { path, label }: Props = $props();

  let published = $state<PublishedToolState | null>(null);

  $effect(() =>
    subscribeToolState((latest) => {
      published = latest;
    }),
  );

  const href = $derived.by(() => {
    const step = published?.tool.nextStep;
    return published && step
      ? nextStepHref(path, step, published.state, published.tool.sensitiveKeys)
      : path;
  });
</script>

<a {href}>{label}</a>
