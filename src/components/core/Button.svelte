<!--
  Button. Renders <button type="button"> by default and <a> when `href` is given, in
  any variant. Without children it is icon-only and `label` becomes its accessible name.
  Zero client JS from .astro; the loading guard only runs inside islands.
-->
<script lang="ts">
  import { loader } from "../../icons";
  import type { AnyIcon } from "./icon";
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";
  import Icon from "./Icon.svelte";

  interface Common {
    variant?: "primary" | "secondary" | "ghost";
    size?: "sm" | "md";
    icon?: AnyIcon;
    iconPosition?: "start" | "end";
    class?: string;
  }

  // One attribute interface with small unions on top: a union of full HTML attribute types is
  // too complex for `astro check` (ts 2590). Attributes are listed, not spread: a spread makes
  // Svelte hydrate every attribute through its generic path, which costs load time in islands
  //. A new attribute is added here and in the markup below.
  interface Attrs
    extends
      Common,
      Pick<
        HTMLButtonAttributes,
        "id" | "tabindex" | "onclick" | "aria-controls" | "aria-describedby" | "aria-expanded"
      >,
      Pick<HTMLAnchorAttributes, "target" | "rel" | "download" | "hreflang" | "referrerpolicy"> {}

  type Element =
    | {
        href?: never;
        type?: "button" | "submit" | "reset";
        disabled?: boolean;
        /** Busy: keeps focus and the label's width, blocks activation, shows a spinner. */
        loading?: boolean;
      }
    | { href: string; type?: never; disabled?: never; loading?: never };

  type Content =
    { children: Snippet; label?: never } | { children?: never; label: string; icon: AnyIcon };

  type Props = Attrs & Element & Content;

  let {
    variant = "primary",
    size = "md",
    icon,
    iconPosition = "start",
    label,
    class: className,
    children,
    href,
    loading = false,
    disabled,
    type = "button",
    id,
    tabindex,
    onclick,
    "aria-controls": ariaControls,
    "aria-describedby": ariaDescribedby,
    "aria-expanded": ariaExpanded,
    target,
    rel,
    download,
    hreflang,
    referrerpolicy,
  }: Props = $props();

  const iconSize = $derived(size === "sm" ? 16 : 20);
  const classes = $derived([
    "btn",
    `btn-${variant}`,
    `btn-${size}`,
    !children && "btn-icon-only",
    className,
  ]);

  function handleClick(event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement }) {
    if (loading) {
      // Also stops form submission, including implicit submission by Enter in a text field.
      event.preventDefault();
      return;
    }
    onclick?.(event);
  }
</script>

{#snippet content()}
  {#if loading}
    <span class="spinner"><span class="spin"><Icon icon={loader} size={iconSize} /></span></span>
  {/if}
  <span class="content">
    {#if icon && iconPosition === "start"}<Icon {icon} size={iconSize} />{/if}
    {#if children}<span>{@render children()}</span>{/if}
    {#if icon && iconPosition === "end"}<Icon {icon} size={iconSize} />{/if}
  </span>
{/snippet}

{#if href !== undefined}
  <a
    {id}
    {tabindex}
    onclick={onclick as HTMLAnchorAttributes["onclick"]}
    aria-controls={ariaControls}
    aria-describedby={ariaDescribedby}
    aria-expanded={ariaExpanded}
    {target}
    {rel}
    {download}
    {hreflang}
    {referrerpolicy}
    {href}
    class={classes}
    aria-label={label}
  >
    {@render content()}
  </a>
{:else}
  <button
    {id}
    {tabindex}
    aria-controls={ariaControls}
    aria-describedby={ariaDescribedby}
    aria-expanded={ariaExpanded}
    {type}
    {disabled}
    class={classes}
    aria-label={label}
    aria-busy={loading || undefined}
    aria-disabled={loading || undefined}
    onclick={handleClick}
  >
    {@render content()}
  </button>
{/if}

<style>
  /* Repeats the order from index.css so this layer never lands first (see src/styles/index.css). */
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: 2.5rem;
      min-inline-size: 2.5rem;
      padding-block: var(--space-1);
      padding-inline: var(--space-4);
      /* Transparent border: invisible normally, drawn as an outline in forced-colors mode. */
      border: 1px solid transparent;
      border-radius: var(--r-control);
      font-family: inherit;
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-medium);
      line-height: var(--line-height-body);
      text-align: center;
      text-decoration: none;
      cursor: pointer;
      transition-property: opacity, transform;
      transition-duration: var(--dur-1);
      transition-timing-function: var(--ease-out);
    }

    .btn-sm {
      min-block-size: 2rem;
      min-inline-size: 2rem;
      padding-block: var(--space-1);
      padding-inline: var(--space-3);
      font-size: var(--font-size-sm);
    }

    .btn-icon-only {
      padding-inline: 0;
    }

    .content {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
    }

    /* The accent fill is for primary buttons only. */
    .btn-primary {
      color: var(--on-accent);
      background-color: var(--accent);
    }

    .btn-primary:hover:not(:disabled, [aria-busy="true"]) {
      color: var(--on-accent);
      background-color: var(--accent-hover);
    }

    .btn-secondary {
      color: var(--ink);
      background-color: var(--surface);
      border-color: var(--border-input);
    }

    .btn-secondary:hover:not(:disabled, [aria-busy="true"]) {
      color: var(--ink);
      border-color: var(--ink);
    }

    .btn-ghost {
      color: var(--ink);
      background-color: transparent;
    }

    .btn-ghost:hover:not(:disabled, [aria-busy="true"]) {
      color: var(--ink);
      background-color: var(--tint);
    }

    .btn:active:not(:disabled, [aria-busy="true"]) {
      transform: translateY(1px);
    }

    .btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    .btn[aria-busy="true"] {
      cursor: progress;
    }

    /* The label stays in the accessibility tree and keeps the button's width. */
    .btn[aria-busy="true"] .content {
      opacity: 0;
    }

    .spinner {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
    }

    /* A continuous indicator, not a transition, so the 200ms motion cap does not apply. */
    .spin {
      display: inline-flex;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to {
        transform: rotate(1turn);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .spin {
        animation: none;
      }
    }
  }
</style>
