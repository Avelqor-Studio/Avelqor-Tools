<!--
  Field: a visible label tied to its control, an optional hint and an error
  linked via aria-describedby, aria-invalid, and native `required` with an aria-hidden asterisk.
  Built-in controls via `type`; any other control via the `control` snippet, which receives the
  attributes to spread onto it. Radio renders a div with role="radiogroup", named by its visible
  label through aria-labelledby (the ARIA radio group pattern), not a fieldset: a fieldset can't
  be a CSS subgrid in Chromium, which HEIC to JPG's options row needs. `disabled` goes
  onto every radio. Ids come from $props.id(), so they match between server render and
  hydration.
-->
<script lang="ts">
  import { CircleAlert } from "lucide";
  import { chevronDown } from "../../icons";
  import type { Snippet } from "svelte";
  import type {
    HTMLInputAttributes,
    HTMLSelectAttributes,
    HTMLTextareaAttributes,
  } from "svelte/elements";
  import Icon from "./Icon.svelte";

  interface Option {
    value: string;
    label: string;
    disabled?: boolean;
  }

  /** Spread onto a custom control: `{#snippet control(attrs)}<input {...attrs} />{/snippet}`. */
  interface ControlAttrs {
    id: string;
    required: boolean;
    "aria-describedby": string | undefined;
    "aria-invalid": "true" | undefined;
  }

  interface Base {
    label: string;
    hint?: string | undefined;
    error?: string | undefined;
    required?: boolean;
    disabled?: boolean;
    id?: string;
    class?: string;
    /** Radio only: the options as one bordered row of segments (native radios, visually hidden). */
    segmented?: boolean;
  }

  type Owned = "type" | "value" | "checked" | "class" | "id" | "required" | "disabled" | "children";
  type Described = "aria-describedby" | "aria-invalid";
  type InputAttrs = Omit<HTMLInputAttributes, Owned | Described>;

  // One attribute interface with small unions on top: a union of full HTML attribute types is
  // too complex for `astro check` (ts 2590).
  interface Attrs
    extends Base, InputAttrs, Pick<HTMLTextareaAttributes, "rows" | "cols" | "wrap"> {}

  interface NoShape {
    value?: never;
    checked?: never;
    options?: never;
    control?: never;
  }

  type Shape =
    | (Omit<NoShape, "value"> & {
        type: "text" | "time" | "date" | "color" | "textarea";
        value?: string;
      })
    | (Omit<NoShape, "value"> & { type: "number"; value?: number | null })
    | (Omit<NoShape, "checked"> & { type: "checkbox"; checked?: boolean })
    | (Omit<NoShape, "value" | "options"> & {
        type: "select" | "radio";
        value?: string;
        options: Option[];
      })
    | (Omit<NoShape, "control"> & { type?: never; control: Snippet<[ControlAttrs]> });

  type Props = Attrs & Shape;

  let {
    label,
    hint,
    error,
    required = false,
    disabled = false,
    id: idProp,
    class: className,
    type,
    value = $bindable(),
    checked = $bindable(),
    options = [],
    control,
    segmented = false,
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const id = $derived(idProp ?? `field-${uid}`);
  const hintId = $derived(`${id}-hint`);
  const errorId = $derived(`${id}-error`);
  const describedBy = $derived(
    [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined,
  );
  const invalid = $derived<"true" | undefined>(error ? "true" : undefined);
  const attrs = $derived<ControlAttrs>({
    id,
    required,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
  });
  const inputRest = $derived(rest as InputAttrs);

  // A select changed before it hydrated keeps the user's choice. Svelte's binding keeps
  // what was typed into a text or number input, but sets a select back to the bound value; a
  // deferred part (Deferred.svelte) hydrates well after the page shows its controls. The server's
  // select is in the document while this runs during hydration, before the binding does.
  function keepChoice(): void {
    if (import.meta.env.SSR || type !== "select") return;
    const server = document.getElementById(id);
    if (
      server instanceof HTMLSelectElement &&
      server.value !== value &&
      options.some((option) => option.value === server.value)
    ) {
      value = server.value;
    }
  }
  keepChoice();
</script>

{#snippet mark()}
  {#if required}<span class="required" aria-hidden="true">*</span>{/if}
{/snippet}

{#snippet hintMessage()}
  {#if hint}<p id={hintId} class="hint">{hint}</p>{/if}
{/snippet}

{#snippet errorMessage()}
  <!-- Always present so the polite live region exists before an error appears. -->
  <p id={errorId} class={["error", !error && "error-empty"]} aria-live="polite">
    {#if error}
      <span class="error-icon"><Icon icon={CircleAlert} size={16} /></span>
      <span>{error}</span>
    {/if}
  </p>
{/snippet}

{#if type === "radio"}
  <div
    class={["field", "group", segmented && "segmented", className]}
    role="radiogroup"
    aria-labelledby={`${id}-label`}
    aria-describedby={describedBy}
    aria-invalid={invalid}
    aria-required={required || undefined}
    aria-disabled={disabled || undefined}
  >
    <div id={`${id}-label`} class="label">{label}{@render mark()}</div>
    {@render hintMessage()}
    <div class="choices">
      {#each options as option, index (option.value)}
        <label class="choice">
          <input
            {...inputRest}
            class="box"
            type="radio"
            id={`${id}-${index}`}
            name={inputRest.name ?? id}
            value={option.value}
            disabled={disabled || option.disabled}
            {required}
            bind:group={value}
          />
          <span>{option.label}</span>
        </label>
      {/each}
    </div>
    {@render errorMessage()}
  </div>
{:else if type === "checkbox"}
  <div class={["field", className]}>
    <div class="choice">
      <input {...inputRest} {...attrs} class="box" type="checkbox" {disabled} bind:checked />
      <label for={id}>{label}{@render mark()}</label>
    </div>
    {@render hintMessage()}
    {@render errorMessage()}
  </div>
{:else}
  <div class={["field", className]}>
    <label class="label" for={id}>{label}{@render mark()}</label>
    {@render hintMessage()}
    {#if type === "text"}
      <input {...inputRest} {...attrs} class="control" type="text" {disabled} bind:value />
    {:else if type === "time"}
      <input {...inputRest} {...attrs} class="control" type="time" {disabled} bind:value />
    {:else if type === "date"}
      <input {...inputRest} {...attrs} class="control" type="date" {disabled} bind:value />
    {:else if type === "number"}
      <input {...inputRest} {...attrs} class="control" type="number" {disabled} bind:value />
    {:else if type === "color"}
      <input {...inputRest} {...attrs} class="control color" type="color" {disabled} bind:value />
    {:else if type === "textarea"}
      <textarea
        rows={3}
        {...rest as HTMLTextareaAttributes}
        {...attrs}
        class="control"
        {disabled}
        bind:value></textarea>
    {:else if type === "select"}
      <div class="select">
        <select {...rest as HTMLSelectAttributes} {...attrs} class="control" {disabled} bind:value>
          {#each options as option (option.value)}
            <option value={option.value} disabled={option.disabled}>{option.label}</option>
          {/each}
        </select>
        <span class="chevron"><Icon icon={chevronDown} size={20} /></span>
      </div>
    {:else if control}
      {@render control(attrs)}
    {/if}
    {@render errorMessage()}
  </div>
{/if}

<style>
  /* Repeats the order from index.css so this layer never lands first (see src/styles/index.css). */
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
    }

    .label {
      padding: 0;
      font-weight: var(--font-weight-medium);
    }

    .required {
      margin-inline-start: var(--space-1);
    }

    .hint {
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .error {
      display: flex;
      align-items: flex-start;
      gap: var(--space-1);
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-medium);
      color: var(--danger);
    }

    /* The empty live region takes no space; the flex gap before it is cancelled. */
    .error-empty {
      margin-block-start: calc(-1 * var(--space-2));
    }

    /* Fields side by side in a grid marked .field-row: the label, hint, control and error of each
       field take one row each, shared across the columns through subgrid, so a hint on one field
       never pushes its control below its neighbour's. The error is always the last child and the
       control the one before it. */
    :global(.field-row) > .field {
      display: grid;
      grid-row: span 4;
      grid-template-rows: subgrid;
      row-gap: 0;
    }

    :global(.field-row) > .field > .label {
      grid-row: 1;
    }

    :global(.field-row) > .field > .hint {
      grid-row: 2;
      margin-block-start: var(--space-2);
    }

    :global(.field-row) > .field > :nth-last-child(2) {
      grid-row: 3;
      margin-block-start: var(--space-2);
    }

    :global(.field-row) > .field > .error {
      grid-row: 4;
      margin-block-start: var(--space-2);
    }

    :global(.field-row) > .field > .error-empty {
      margin-block-start: 0;
    }

    .error-icon {
      display: inline-flex;
      flex-shrink: 0;
      margin-block-start: 0.125rem;
    }

    .control {
      inline-size: 100%;
      min-block-size: 2.75rem;
      padding-block: var(--space-2);
      padding-inline: var(--space-3);
      font: inherit;
      color: var(--ink);
      background-color: var(--surface);
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
    }

    .control::placeholder {
      color: var(--muted);
      opacity: 1;
    }

    .control:hover:not(:disabled, [aria-invalid="true"]) {
      border-color: var(--ink);
    }

    /* The focus ring itself comes from base.css :focus-visible. */
    .control:focus-visible:not([aria-invalid="true"]) {
      border-color: var(--ink);
    }

    /* A time or date control's focus can sit on a part inside it (an hour, minute, day or month
       segment, the picker button), where Chromium matches neither :focus-visible nor :focus on
       the input: it gets the same ring whenever focus is within it. */
    input[type="time"].control:focus-within,
    input[type="date"].control:focus-within {
      outline: var(--focus-ring-width) solid var(--focus);
      outline-offset: var(--focus-ring-offset);
    }

    input[type="time"].control:focus-within:not([aria-invalid="true"]),
    input[type="date"].control:focus-within:not([aria-invalid="true"]) {
      border-color: var(--ink);
    }

    /* Error: a 2px danger edge without layout shift; the icon and message carry the meaning too. */
    .control[aria-invalid="true"] {
      border-color: var(--danger);
      box-shadow: inset 0 0 0 1px var(--danger);
    }

    .control:disabled,
    .box:disabled {
      cursor: not-allowed;
    }

    .control:disabled {
      color: var(--muted);
      background-color: var(--paper);
      border-color: var(--hairline);
    }

    .color {
      inline-size: 4rem;
      block-size: 2.75rem;
      padding: var(--space-1);
      cursor: pointer;
    }

    .select {
      position: relative;
    }

    .select .control {
      appearance: none;
      padding-inline-end: calc(var(--space-8) + var(--space-2));
      cursor: pointer;
    }

    .chevron {
      position: absolute;
      inset-block: 0;
      inset-inline-end: var(--space-3);
      display: flex;
      align-items: center;
      color: var(--muted);
      pointer-events: none;
    }

    .choices {
      display: flex;
      flex-direction: column;
    }

    .choice {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-block-size: 2.75rem;
    }

    .choice label,
    label.choice {
      cursor: pointer;
    }

    .box {
      flex-shrink: 0;
      inline-size: 1.5rem;
      block-size: 1.5rem;
      margin: 0;
      accent-color: var(--ink);
      cursor: pointer;
    }

    .group:disabled .choice,
    .choice:has(.box:disabled) {
      color: var(--muted);
      cursor: not-allowed;
    }

    /* Segmented: the radios stay real and focusable (arrow keys, form value); each label is a
       segment, and the focus ring the radio would draw moves to it. Selection is shown by more
       than colour (WCAG 1.4.1): an inverted fill and a heavier weight.
       Segments share one fixed width, wide enough for the heavier label, so selecting moves
       nothing. The focus ring stays outside, apart from the selection. */
    .segmented .choices {
      display: grid;
      grid-auto-columns: 1fr;
      grid-auto-flow: column;
      inline-size: fit-content;
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
    }

    .segmented .choice {
      position: relative;
      justify-content: center;
      min-inline-size: 5rem;
      padding-inline: var(--space-4);
      font-weight: var(--font-weight-medium);
      color: var(--muted);
    }

    .segmented .choice + .choice {
      border-inline-start: 1px solid var(--border-input);
    }

    .segmented .choice:first-child {
      border-start-start-radius: var(--r-control);
      border-end-start-radius: var(--r-control);
    }

    .segmented .choice:last-child {
      border-start-end-radius: var(--r-control);
      border-end-end-radius: var(--r-control);
    }

    .segmented .box {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      opacity: 0;
    }

    .segmented .choice:has(.box:checked) {
      font-weight: var(--font-weight-semibold);
      color: var(--on-selected);
      background-color: var(--selected);
    }

    .segmented .choice:has(.box:focus-visible) {
      z-index: 1;
      outline: var(--focus-ring-width) solid var(--focus);
      outline-offset: var(--focus-ring-offset);
    }

    /* Four segments don't fit one row below about 23rem (WCAG 1.4.10 at 320 px): they
       share the width and long labels hyphenate. Kept small so this component's CSS stays
       under the stylesheet inline limit (one request fewer). */
    @media (width < 23rem) {
      .segmented .choices:has(> :nth-child(4)) > .choice {
        min-inline-size: 0;
        padding-inline: var(--space-2);
        overflow-wrap: anywhere;
        hyphens: auto;
        text-align: center;
      }
    }
  }
</style>
