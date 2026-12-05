<!--
  The QR generator's shapes and logo: module shape, corner
  style, logo and logo size, shown between the island's colors and error correction. Loaded when
  the panel is first opened, so none of it is in the page's initial JavaScript. It edits the island's draft in place; the logo is
  handed back through `onlogo` and never becomes part of the draft or the share link.
  Adding a logo raises error correction to High; the user may lower it again, and the warnings say
  what that costs. Corner style sets the ring and the center of the finder patterns together: only
  matching pairs are offered. The control that had focus is replaced when a logo is
  added or removed, so focus moves to its successor: the chosen logo size, or the file picker.
-->
<script lang="ts">
  import { X } from "lucide";
  import { tick } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { type Locale, t, type UiKey } from "../../i18n";
  import "../../i18n/deferred";
  import type { LogoImage } from "../../lib/qr/logo";
  import { FINDER_STYLES, LOGO_SIZES, MODULE_STYLES } from "../../lib/qr/options";
  import { checkLogoSize, isLogoFile, LOGO_ACCEPT, LOGO_MAX_BYTES, readLogo } from "./logo-file";
  import type { Draft } from "./state";

  interface Props {
    draft: Draft;
    logo: LogoImage | null;
    onlogo: (logo: LogoImage | null) => void;
    locale: Locale;
    uid: string;
  }

  let { draft = $bindable(), logo, onlogo, locale, uid }: Props = $props();

  let logoStatus = $state("");
  let logoArea: HTMLElement | undefined = $state();
  let logoError = $state<string | undefined>(undefined);

  const options = (values: readonly string[], prefix: string) =>
    values.map((value) => ({ value, label: t(`${prefix}.${value}` as UiKey, {}, locale) }));

  const moduleOptions = $derived(options(MODULE_STYLES, "qr.moduleStyle"));
  const cornerOptions = $derived(options(FINDER_STYLES, "qr.corners"));
  const logoSizeOptions = $derived(options(LOGO_SIZES, "qr.logoSize"));

  // One choice draws the ring and the center of each finder pattern alike.
  $effect(() => {
    if (draft.finderInner !== draft.finderOuter) draft.finderInner = draft.finderOuter;
  });

  /** Checks the picked file (type, size, first bytes), decodes it and hands it to the island. */
  async function pickLogo(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    logoError = undefined;
    logoStatus = "";
    const typed = LOGO_ACCEPT.includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!typed || !(await isLogoFile(file))) {
      logoError = t("qr.logo.wrongType", {}, locale);
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      logoError = t("qr.logo.tooLarge", {}, locale);
      return;
    }
    const size = await checkLogoSize(file);
    if (size === "tooManyPixels") {
      logoError = t("qr.logo.tooManyPixels", {}, locale);
      return;
    }
    const image = size === "ok" ? await readLogo(file) : null;
    if (!image) {
      logoError = t("qr.logo.unreadable", {}, locale);
      return;
    }
    draft.ecc = "H";
    onlogo(image);
    logoStatus = t("qr.logo.added", {}, locale);
    await focusIn("input[type=radio]:checked");
  }

  async function removeLogo(): Promise<void> {
    onlogo(null);
    logoStatus = t("qr.logo.removed", {}, locale);
    await focusIn("input[type=file]");
  }

  /** Focuses the logo area's control matching `selector` once the new controls are drawn. */
  async function focusIn(selector: string): Promise<void> {
    await tick();
    logoArea?.querySelector<HTMLElement>(selector)?.focus();
  }
</script>

<div class="shapes">
  <Field
    type="radio"
    class="choice-grid"
    label={t("qr.moduleStyle", {}, locale)}
    name={`${uid}-modules`}
    options={moduleOptions}
    bind:value={draft.moduleStyle}
  />
  <Field
    type="radio"
    class="choice-grid"
    label={t("qr.corners", {}, locale)}
    hint={t("qr.corners.hint", {}, locale)}
    name={`${uid}-corners`}
    options={cornerOptions}
    bind:value={draft.finderOuter}
  />

  <div class="logo" bind:this={logoArea}>
    {#if logo}
      <p class="logo-title">{t("qr.logo", {}, locale)}</p>
      <Field
        type="radio"
        class="choice-grid"
        label={t("qr.logoSize", {}, locale)}
        name={`${uid}-logo-size`}
        options={logoSizeOptions}
        bind:value={draft.logoSize}
      />
      <div>
        <Button variant="secondary" icon={X} onclick={removeLogo}
          >{t("qr.logo.remove", {}, locale)}</Button
        >
      </div>
    {:else}
      <Field
        label={t("qr.logo", {}, locale)}
        hint={t("qr.logo.hint", {}, locale)}
        error={logoError}
      >
        {#snippet control(attrs)}
          <input
            {...attrs}
            class="file"
            type="file"
            accept={LOGO_ACCEPT.join(",")}
            onchange={pickLogo}
          />
        {/snippet}
      </Field>
    {/if}
    <p class="logo-status" role="status">{logoStatus}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .shapes {
      display: grid;
      gap: var(--space-4);
    }

    .logo {
      display: grid;
      gap: var(--space-3);
    }

    .logo-title {
      margin: 0;
      font-weight: var(--font-weight-medium);
    }

    /* The picker's button looks like a secondary button (Button.svelte), from the same tokens. */
    .file {
      max-inline-size: 100%;
      border-radius: var(--r-control);
      font: inherit;
      font-size: var(--font-size-sm);
      color: var(--muted);
    }

    .file::file-selector-button {
      min-block-size: 2.5rem;
      margin-inline-end: var(--space-3);
      padding-block: var(--space-1);
      padding-inline: var(--space-4);
      border: 1px solid var(--border-input);
      border-radius: var(--r-control);
      color: var(--ink);
      background-color: var(--surface);
      font: inherit;
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-medium);
      cursor: pointer;
    }

    .file:hover::file-selector-button {
      border-color: var(--ink);
    }

    /* The ring is base.css :focus-visible on the whole picker, kept tight around it; the button
       takes the focused border of Field's controls. */
    .file:focus-visible {
      outline: var(--focus-ring-width) solid var(--focus);
      outline-offset: var(--focus-ring-offset);
    }

    .file:focus-visible::file-selector-button {
      border-color: var(--ink);
    }

    .logo-status {
      margin: 0;
      font-size: var(--font-size-sm);
    }
  }
</style>
