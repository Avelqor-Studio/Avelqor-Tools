<!--
  Dropzone states for the design preview (/dev/components/): dragging, loading and
  rejections, each held by a synthetic event dispatched on mount. Preview-only: Dropzone itself
  has no switch for these states.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import Dropzone from "../../components/core/Dropzone.svelte";
  import { Upload } from "lucide";

  const ACCEPT = [".png", "image/png"];

  let dragging = $state<HTMLElement>();
  let loading = $state<HTMLElement>();
  let errors = $state<HTMLElement>();

  const zoneIn = (wrapper: HTMLElement | undefined): Element | null | undefined =>
    wrapper?.querySelector('[role="group"]');

  const transfer = (files: { name: string; type: string; size: number }[]): DataTransfer => {
    const data = new DataTransfer();
    for (const { name, type, size } of files) {
      data.items.add(new File([new Uint8Array(size)], name, { type }));
    }
    return data;
  };

  onMount(() => {
    const one = () => transfer([{ name: "photo.png", type: "image/png", size: 16 }]);
    zoneIn(dragging)?.dispatchEvent(
      new DragEvent("dragenter", { dataTransfer: one(), bubbles: true, cancelable: true }),
    );
    zoneIn(loading)?.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: one(), bubbles: true, cancelable: true }),
    );
    const mixed = transfer([
      { name: "photo.png", type: "image/png", size: 16 },
      { name: "notes.gif", type: "image/gif", size: 16 },
      { name: "large.png", type: "image/png", size: 150_000 },
      { name: "extra.png", type: "image/png", size: 16 },
    ]);
    zoneIn(errors)?.dispatchEvent(
      new DragEvent("drop", { dataTransfer: mixed, bubbles: true, cancelable: true }),
    );
  });
</script>

<div class="states">
  <div class="state" bind:this={dragging}>
    <p class="caption">Dragging over</p>
    <Dropzone icon={Upload} label="Choose files (dragging)" accept={ACCEPT} onfiles={() => {}} />
  </div>
  <div class="state" bind:this={loading}>
    <p class="caption">Loading (checking contents)</p>
    <!-- The contents check never settles, so the button stays busy. -->
    <Dropzone
      icon={Upload}
      label="Choose files (loading)"
      accept={ACCEPT}
      signature={() => new Promise(() => {})}
      onfiles={() => {}}
    />
  </div>
  <div class="state" bind:this={errors}>
    <p class="caption">Added and rejected files</p>
    <Dropzone
      icon={Upload}
      label="Choose files (errors)"
      accept={ACCEPT}
      maxFiles={1}
      maxBytes={100_000}
      onfiles={() => {}}
    />
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .states {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
      align-items: start;
      gap: var(--space-6);
    }

    .state {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .caption {
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-medium);
      color: var(--muted);
    }
  }
</style>
