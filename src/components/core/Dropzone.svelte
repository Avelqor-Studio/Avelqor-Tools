<!--
  Dropzone. A real <button> opens a visually hidden
  file input; files can also be dropped on the zone, or pasted while focus is inside it (the zone
  takes focus on click via tabindex="-1", without adding a Tab stop). Every add (one pick, drop or
  paste) is screened by `screenFiles` in dropzone.ts: `maxFiles` limits that add only, not the
  total across adds, so a tool that keeps earlier files enforces its own total. Accepted files go
  to `onfiles`; each rejected file gets a specific message, shown inline and announced in a polite
  live region. Files stay in the browser; only `signature` reads their contents. The zone ends with
  the on-device line (the file tools' privacy line), shown in every state.
-->
<script lang="ts">
  import { CircleAlert } from "lucide";
  import { tick } from "svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import Button from "./Button.svelte";
  import {
    addedMessage,
    onFirstIntent,
    rejectionMessage,
    type Signature,
    screenFiles,
    warmFormatBytes,
  } from "./dropzone";
  import Icon from "./Icon.svelte";
  import { type AnyIcon, iconBody, iconStrokeWidth } from "./icon";

  interface Props {
    /** Visible label of the button, e.g. "Choose images". */
    label: string;
    /** Icon above the button (src/icons, or Lucide where the set has none), decorative: names
     what the tool takes or does. */
    icon: AnyIcon;
    /** Text under the button; defaults to the drag-and-paste hint. */
    hint?: string;
    /** Extensions (`.heic`) and MIME types (`image/heic`, `image/*`), any case. Empty accepts all. */
    accept?: readonly string[];
    /** Most files accepted from one add. */
    maxFiles?: number;
    maxBytes?: number;
    signature?: Signature;
    /** Formats named in the type messages (e.g. "JPG, PNG or WebP"); defaults to the accept list. */
    typeLabel?: string;
    onfiles: (files: File[]) => void;
    disabled?: boolean;
    /** Shows "Processed on your device. Never uploaded." at the bottom of the zone. */
    onDevice?: boolean;
    locale?: Locale;
    id?: string;
    class?: string;
  }

  let {
    label,
    icon,
    hint,
    accept = [],
    maxFiles,
    maxBytes,
    signature,
    typeLabel,
    onfiles,
    disabled = false,
    onDevice = true,
    locale = i18nConfig.defaultLocale,
    id: idProp,
    class: className,
  }: Props = $props();

  const uid = $props.id();
  const id = $derived(idProp ?? `dropzone-${uid}`);
  const hintId = $derived(`${id}-hint`);
  const statusId = $derived(`${id}-status`);
  const iconMarkup = $derived(iconBody(icon));
  const iconStroke = $derived(iconStrokeWidth(icon));

  let input = $state<HTMLInputElement>();
  let dragDepth = 0;
  let dragging = $state(false);
  let pending = $state(0);
  let added = $state("");
  let errors = $state<string[]>([]);

  const describedBy = $derived(
    [hintId, (added || errors.length > 0) && statusId].filter(Boolean).join(" "),
  );

  async function add(files: File[]) {
    if (disabled || files.length === 0) return;
    const options = { accept, maxFiles, maxBytes, signature, typeLabel };
    pending++;
    try {
      const { accepted, rejected } = await screenFiles(files, options);
      // Clear first so a repeated message is announced again.
      added = "";
      errors = [];
      await tick();
      added = accepted.length > 0 ? addedMessage(accepted.length, locale) : "";
      errors = rejected.map((rejection) => rejectionMessage(rejection, options, locale));
      if (accepted.length > 0) onfiles(accepted);
    } finally {
      pending--;
    }
  }

  function handleChange() {
    if (!input) return;
    const files = [...(input.files ?? [])];
    // Lets the same file be picked again.
    input.value = "";
    void add(files);
  }

  const carriesFiles = (event: DragEvent): boolean =>
    event.dataTransfer?.types.includes("Files") ?? false;

  function handleDragEnter(event: DragEvent) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (disabled) return;
    dragDepth++;
    dragging = true;
  }

  function handleDragOver(event: DragEvent) {
    if (!carriesFiles(event) || !event.dataTransfer) return;
    // Also when disabled, so a missed drop never opens the file in the tab.
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? "none" : "copy";
  }

  function handleDragLeave() {
    if (!dragging) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragging = false;
  }

  function handleDrop(event: DragEvent) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    dragging = false;
    void add([...(event.dataTransfer?.files ?? [])]);
  }

  // The first Intl.NumberFormat costs tens of ms on a slow CPU. Build formatBytes's formatters on
  // the first sign of use, after the next paint, so neither page load nor the first file's
  // render pays for it.
  function warmOnIntent(node: HTMLElement) {
    return onFirstIntent(node, () => {
      requestAnimationFrame(() => setTimeout(() => warmFormatBytes(locale)));
    });
  }

  function handlePaste(event: ClipboardEvent) {
    const files = [...(event.clipboardData?.files ?? [])];
    if (disabled || files.length === 0) return;
    event.preventDefault();
    void add(files);
  }
</script>

<div class={["dropzone", className]}>
  <div
    class={["zone", dragging && "zone-dragging", disabled && "zone-disabled"]}
    role="group"
    aria-labelledby={id}
    tabindex="-1"
    {@attach warmOnIntent}
    ondragenter={handleDragEnter}
    ondragover={handleDragOver}
    ondragleave={handleDragLeave}
    ondrop={handleDrop}
    onpaste={handlePaste}
  >
    <!-- Icon's markup at 32 px with the wrapper written out (Dropzone.test.ts checks they match):
      static markup costs nothing to hydrate, Icon's props do. Safe: iconMarkup is built
      only from the supplied icon files or constant Lucide data. -->
    <span class="zone-icon"
      ><svg
        xmlns="http://www.w3.org/2000/svg"
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width={iconStroke}
        stroke-linecap="round"
        stroke-linejoin="round"
        focusable="false"
        aria-hidden="true">{@html iconMarkup}</svg
      ></span
    >
    <Button
      variant="secondary"
      {id}
      {disabled}
      loading={pending > 0}
      aria-describedby={describedBy}
      onclick={() => input?.click()}
    >
      {label}
    </Button>
    <p id={hintId} class="hint">{hint ?? t("dropzone.hint", {}, locale)}</p>
    <input
      bind:this={input}
      class="file-input"
      type="file"
      tabindex="-1"
      aria-hidden="true"
      accept={accept.length > 0 ? accept.join(",") : undefined}
      multiple={maxFiles !== 1}
      {disabled}
      onchange={handleChange}
    />
    {#if onDevice}
      <!-- Not in the button's aria-describedby: read once in the zone, not on every focus. Lucide's
        Lock as static markup, as Icon renders it at 16 px (Dropzone.test.ts checks they match). -->
      <p class="on-device">
        <span class="on-device-icon"
          ><svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            focusable="false"
            aria-hidden="true"
            ><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path
              d="M7 11V7a5 5 0 0 1 10 0v4"
            /></svg
          ></span
        >{t("dropzone.onDevice", {}, locale)}
      </p>
    {/if}
  </div>
  <!-- Always present so the polite live region exists before the first add. -->
  <div
    id={statusId}
    class={["status", !added && errors.length === 0 && "status-empty"]}
    aria-live="polite"
  >
    {#if added}<p class="added">{added}</p>{/if}
    {#if errors.length > 0}
      <ul class="errors">
        {#each errors as error}
          <li class="error">
            <span class="error-icon"><Icon icon={CircleAlert} size={16} /></span>
            <span>{error}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  /* Repeats the order from index.css so this layer never lands first (see src/styles/index.css). */
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .dropzone {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      min-inline-size: 0;
    }

    .zone {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-8) var(--space-4);
      text-align: center;
      color: var(--ink);
      background-color: var(--surface);
      background-image: var(--card-gradient);
      /* Same width in every state, so dragging over never shifts the layout. Dashed until a drag
         is over it, then solid in the text color. */
      border: 1px dashed var(--border-input);
      border-radius: var(--r-panel);
    }

    .zone-dragging {
      border-style: solid;
      border-color: var(--ink);
    }

    .zone-disabled {
      color: var(--muted);
      background-color: var(--paper);
      background-image: none;
      border-color: var(--hairline);
    }

    .zone-icon {
      display: inline-flex;
      color: var(--muted);
    }

    .zone-dragging .zone-icon {
      color: var(--ink);
    }

    .hint {
      max-inline-size: 40ch;
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    /* Same text, size and position in every state, so no state changes the zone's height. */
    .on-device {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      margin-block-start: var(--space-1);
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-medium);
      color: var(--ink);
    }

    /* Muted with the rest of a disabled zone; the Lock follows on currentColor. */
    .zone-disabled .on-device {
      color: var(--muted);
    }

    .on-device-icon {
      display: inline-flex;
      flex-shrink: 0;
    }

    .file-input {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    .status {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      font-size: var(--font-size-sm);
    }

    /* The empty live region takes no space; the flex gap before it is cancelled. */
    .status-empty {
      margin-block-start: calc(-1 * var(--space-3));
    }

    .added {
      font-weight: var(--font-weight-medium);
    }

    .errors {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .error {
      display: flex;
      align-items: flex-start;
      gap: var(--space-1);
      font-weight: var(--font-weight-medium);
      color: var(--danger);
    }

    .error-icon {
      display: inline-flex;
      flex-shrink: 0;
      margin-block-start: 0.125rem;
    }
  }
</style>
