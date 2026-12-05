<!--
  QR code generator island, shared by
  the generator and its WiFi and contact pages: `preset` fixes the content type and hides the
  selector, nothing else differs. Fields hold the draft; the preview follows DEBOUNCE_MS after the
  last change. Everything runs in the browser: the matrix, the SVG and the PNG are built here and
  saved as downloads. The initial island draws the plain style from the matrix; the drawing code
  (render.ts: styles, logo, SVG and PNG writers) loads when the first code appears, and the style
  panel's shapes and logo (StyleControls.svelte) when it is first opened; its
  colors, error correction and quiet zone are server-rendered so the panel works before then. A
  chunk that fails to load (offline, or replaced by a deploy) is not cached: a notice with "Try
  again" shows where it was needed (the one by the downloads is also announced), the next attempt
  imports it afresh, and focus moves on from the removed button. The logo lives only here,
  never in the draft or the share link. Nothing is written to the address while the user types: the share link
  (fragment, replaceState only) is written only when "Copy link" is pressed, and any later edit
  removes it again so the address never describes an older code. The WiFi password is never
  written. Empty input shows an empty state, not a code.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, tick, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { saveBlob } from "../../lib/files/download";
  import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
  import {
    encodeContent,
    type FieldError,
    QR_TYPES,
    type QrFieldName,
    type QrType,
    WIFI_SECURITY,
  } from "../../lib/qr/encode";
  import type { LogoImage } from "../../lib/qr/logo";
  import {
    buildMatrix,
    darkPath,
    ECC_LEVELS,
    HEX_COLOR,
    PNG_SIZES,
    totalModules,
  } from "../../lib/qr/matrix";
  import type { QrStyle } from "../../lib/qr/options";
  import type { RenderOptions, SvgLayers } from "../../lib/qr/render-svg";
  import { warnings } from "../../lib/qr/warnings";
  import { createFragmentSync } from "../../lib/url-state";
  import { codec, DEBOUNCE_MS, type Draft, type Preset, toDraft, toState } from "./state";

  interface Props {
    locale?: Locale;
    preset?: Preset;
  }

  let { locale = i18nConfig.defaultLocale, preset }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);
  const startingState = () => ({ ...codec.defaults, type: preset ?? codec.defaults.type });

  let draft = $state<Draft>(toDraft(startingState()));
  let committed = $state<Draft>(toDraft(startingState()));
  let attempted = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  let announcement = $state("");
  /** The values the address's share link describes (from Copy link or an opened link), if any. */
  let linkedTo: string | null = null;
  /** The decoded logo, if one was added. Never written to the address. */
  let logo = $state.raw<LogoImage | null>(null);
  let render = $state.raw<typeof import("./render") | null>(null);
  let Controls = $state.raw<typeof import("./StyleControls.svelte").default | null>(null);

  /** Which lazy chunk failed to load, shown with "Try again" where it is needed. */
  let renderFailed = $state(false);
  let controlsFailed = $state(false);

  let renderLoad: Promise<typeof import("./render")> | null = null;
  function loadRender(): Promise<typeof import("./render")> {
    renderLoad ??= import("./render").then(
      (module) => {
        renderFailed = false;
        return (render = module);
      },
      (error: unknown) => {
        renderLoad = null;
        // Said when the notice next to the downloads appears, not only when a download is tried.
        if (!renderFailed) announcement = t("qr.loadFailed", {}, locale);
        renderFailed = true;
        throw error;
      },
    );
    return renderLoad;
  }

  let controlsLoad: Promise<unknown> | null = null;
  function loadControls(): void {
    const retry = controlsFailed;
    controlsLoad ??= import("./StyleControls.svelte").then(
      (module) => {
        controlsFailed = false;
        Controls = module.default;
        // Try again is gone: its successor is the first loaded control, the chosen module shape.
        if (retry)
          refocus(() => document.querySelector<HTMLElement>(`[name="${uid}-modules"]:checked`));
      },
      () => {
        controlsLoad = null;
        controlsFailed = true;
      },
    );
  }

  function openStyle(event: Event): void {
    if ((event.currentTarget as HTMLDetailsElement).open && !Controls) loadControls();
  }

  function retryRender(): void {
    loadRender().then(
      () => refocus(() => document.getElementById(`${uid}-png`)),
      () => {},
    );
  }

  /** After a successful Try again, which is then removed: focus its successor unless focus moved. */
  async function refocus(successor: () => HTMLElement | null): Promise<void> {
    await tick();
    if (document.activeElement === document.body) successor()?.focus();
  }

  const values = $derived(toState(committed));
  const type = $derived<QrType>(preset ?? values.type);
  /** The form follows the draft at once; the code follows it after the debounce. */
  const formType = $derived<QrType>(preset ?? toState(draft).type);
  const encoded = $derived(encodeContent(type, values));
  const colorsOk = $derived(HEX_COLOR.test(values.foreground) && HEX_COLOR.test(values.background));
  const matrix = $derived(encoded.ok && colorsOk ? buildMatrix(encoded.payload, values.ecc) : null);
  const shape = $derived<QrStyle>({
    module: values.moduleStyle,
    finderOuter: values.finderOuter,
    finderInner: values.finderInner,
  });
  const placement = $derived(
    matrix && logo && render ? render.placeLogo(matrix, values.logoSize) : null,
  );
  const style = $derived<RenderOptions>({
    foreground: values.foreground,
    background: values.background,
    quietZone: values.quietZone,
    style: shape,
    logo: placement?.ok && logo ? { box: placement.box, image: logo } : null,
  });
  /** What the preview draws: the plain style until the drawing code has loaded. */
  const layers = $derived<SvgLayers | null>(
    !matrix
      ? null
      : render
        ? render.svgLayers(matrix, style)
        : {
            total: totalModules(matrix, values.quietZone),
            crisp: true,
            path: darkPath(matrix, values.quietZone),
            logo: null,
          },
  );
  const notes = $derived(
    matrix
      ? warnings(
          matrix,
          values.foreground,
          values.background,
          values.quietZone,
          placement,
          placement !== null && shape.finderOuter !== "square",
        )
      : [],
  );
  const onlyRequired = $derived(
    !encoded.ok && Object.values(encoded.errors).every((code) => code === "required"),
  );
  /** Why there is no code, as the UI string that says it; also what a failed download announces. */
  const emptyReason = $derived<UiKey>(
    !colorsOk
      ? "qr.colorIssue"
      : encoded.ok
        ? "qr.preview.tooMuch"
        : onlyRequired
          ? "qr.preview.empty"
          : "qr.preview.invalid",
  );

  const label = (name: string) => t(`qr.field.${name}` as UiKey, {}, locale);

  /** The error under a field. A missing value is reported only after a download was tried. */
  function error(name: QrFieldName): string | undefined {
    if (encoded.ok) return undefined;
    const code: FieldError | undefined = encoded.errors[name];
    if (code === undefined || (code === "required" && !attempted)) return undefined;
    return t(`qr.error.${code}` as UiKey, {}, locale);
  }

  const typeOptions = $derived(
    QR_TYPES.map((value) => ({ value, label: t(`qr.type.${value}` as UiKey, {}, locale) })),
  );
  const securityOptions = $derived(
    WIFI_SECURITY.map((value) => ({
      value,
      label: t(`qr.wifiSecurity.${value}` as UiKey, {}, locale),
    })),
  );
  const eccOptions = $derived(
    ECC_LEVELS.map((value) => ({ value, label: t(`qr.ecc.${value}` as UiKey, {}, locale) })),
  );
  const sizeOptions = $derived(
    PNG_SIZES.map((size) => ({
      value: String(size),
      label: t("qr.pngSize.option", { size }, locale),
    })),
  );

  /** Makes the draft the committed values now. Equal content is left alone: no reaction to it. */
  function commit(): void {
    const next = $state.snapshot(draft) as Draft;
    if (JSON.stringify(next) !== JSON.stringify(committed)) committed = next;
  }

  function restore(hash: string): void {
    const { state: decoded, issues } = codec.decode(hash);
    const next = toDraft({ ...decoded, type: preset ?? decoded.type });
    draft = next;
    committed = { ...next };
    linkIssues = issues.length > 0;
    linkedTo = JSON.stringify(committed);
  }

  function reset(): void {
    draft = toDraft(startingState());
    committed = toDraft(startingState());
    attempted = false;
    linkIssues = false;
    logo = null;
    copyStatus = "";
    clearTimeout(announceTimer);
    announcement = "";
    sync.update(codec.defaults);
    sync.flush();
    linkedTo = null;
  }

  async function copyLink(): Promise<void> {
    // The one place state is written to the address; the password is sensitive and left out.
    commit();
    sync.update({ ...toState(committed), type });
    sync.flush();
    linkedTo = JSON.stringify(committed);
    let status: string;
    try {
      await navigator.clipboard.writeText(window.location.href);
      status = t("qr.linkCopied", {}, locale);
    } catch {
      status = t("qr.copyFailed", {}, locale);
    }
    // The logo never goes into a link; say so whenever there is one.
    copyStatus = logo ? `${status} ${t("qr.linkNoLogo", {}, locale)}` : status;
  }

  let announceTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Sets the live region: it is emptied now and filled 100 ms later, in a later task, so even the
   * same message again is a change a screen reader announces. A newer message replaces a pending one.
   */
  function announce(text: string): void {
    announcement = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => (announcement = text), 100);
  }

  async function download(kind: "png" | "svg"): Promise<void> {
    // A click right after typing must not use the previous preview: commit the draft now.
    commit();
    if (!matrix) {
      attempted = true;
      return announce(t(emptyReason, {}, locale));
    }
    const file = `qr-code-${type}.${kind}`;
    const code = matrix;
    // A first failure is announced by loadRender; a repeat click must be heard as well.
    const failed = renderFailed;
    let drawing: typeof import("./render");
    try {
      drawing = render ?? (await loadRender());
    } catch {
      if (failed) announce(t("qr.loadFailed", {}, locale));
      return;
    }
    // Read after the load: the logo's box is placed by the drawing code.
    const options = style;
    const blob =
      kind === "svg"
        ? new Blob([drawing.renderSvg(code, options)], { type: "image/svg+xml" })
        : drawing.pngBlob(code, options, Number(values.pngSize));
    saveBlob(blob, file);
    announce(t("qr.download.started", { file }, locale));
  }

  onMount(() => {
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      sync.dispose();
    };
  });

  // The drawing code follows the first code; a download then never waits for it.
  $effect(() => {
    if (matrix && !render && !renderFailed) loadRender().catch(() => {});
  });

  // Debounce: the preview follows the draft DEBOUNCE_MS after the last change.
  $effect(() => {
    void JSON.stringify(draft);
    const timer = setTimeout(commit, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  // An edit makes a link in the address stale: remove it (it is written again by Copy link).
  $effect(() => {
    const now = JSON.stringify(committed);
    untrack(() => {
      if (linkedTo === null || linkedTo === now) return;
      linkedTo = null;
      copyStatus = "";
      sync.update(codec.defaults);
      sync.flush();
    });
  });
</script>

<div class="generator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("qr.linkIssues", {}, locale)}</p>
  {/if}

  <div class="layout">
    <div class="inputs">
      {#if !preset}
        <Field
          type="radio"
          class="choice-grid"
          label={t("qr.type", {}, locale)}
          name={`${uid}-type`}
          options={typeOptions}
          bind:value={draft.type}
        />
      {/if}

      {#if formType === "url"}
        <Field
          type="text"
          label={label("url")}
          hint={t("qr.field.url.hint", {}, locale)}
          error={error("url")}
          required
          inputmode="url"
          autocomplete="off"
          bind:value={draft.url}
        />
      {:else if formType === "text"}
        <Field
          type="textarea"
          label={label("text")}
          error={error("text")}
          required
          rows={4}
          bind:value={draft.text}
        />
      {:else if formType === "email"}
        <Field
          type="text"
          label={label("emailTo")}
          error={error("emailTo")}
          required
          inputmode="email"
          autocomplete="off"
          bind:value={draft.emailTo}
        />
        <Field type="text" label={label("emailSubject")} bind:value={draft.emailSubject} />
        <Field type="textarea" label={label("emailBody")} rows={3} bind:value={draft.emailBody} />
      {:else if formType === "phone"}
        <Field
          type="text"
          label={label("phoneNumber")}
          hint={t("qr.field.phoneNumber.hint", {}, locale)}
          error={error("phoneNumber")}
          required
          inputmode="tel"
          autocomplete="off"
          bind:value={draft.phoneNumber}
        />
      {:else if formType === "sms"}
        <Field
          type="text"
          label={label("smsNumber")}
          hint={t("qr.field.phoneNumber.hint", {}, locale)}
          error={error("smsNumber")}
          required
          inputmode="tel"
          autocomplete="off"
          bind:value={draft.smsNumber}
        />
        <Field type="textarea" label={label("smsMessage")} rows={3} bind:value={draft.smsMessage} />
      {:else if formType === "whatsapp"}
        <Field
          type="text"
          label={label("waNumber")}
          hint={t("qr.field.waNumber.hint", {}, locale)}
          error={error("waNumber")}
          required
          inputmode="tel"
          autocomplete="off"
          bind:value={draft.waNumber}
        />
        <Field type="textarea" label={label("waMessage")} rows={3} bind:value={draft.waMessage} />
      {:else if formType === "geo"}
        <Field
          type="text"
          label={label("geoLatitude")}
          hint={t("qr.field.geoLatitude.hint", {}, locale)}
          error={error("geoLatitude")}
          required
          inputmode="decimal"
          autocomplete="off"
          bind:value={draft.geoLatitude}
        />
        <Field
          type="text"
          label={label("geoLongitude")}
          hint={t("qr.field.geoLongitude.hint", {}, locale)}
          error={error("geoLongitude")}
          required
          inputmode="decimal"
          autocomplete="off"
          bind:value={draft.geoLongitude}
        />
      {:else if formType === "wifi"}
        <Field
          type="text"
          label={label("wifiSsid")}
          hint={t("qr.field.wifiSsid.hint", {}, locale)}
          error={error("wifiSsid")}
          required
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          bind:value={draft.wifiSsid}
        />
        <Field
          type="radio"
          class="choice-grid"
          label={label("wifiSecurity")}
          name={`${uid}-security`}
          options={securityOptions}
          bind:value={draft.wifiSecurity}
        />
        {#if draft.wifiSecurity !== "nopass"}
          <Field
            type="text"
            label={label("wifiPassword")}
            hint={t("qr.field.wifiPassword.hint", {}, locale)}
            error={error("wifiPassword")}
            required
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            bind:value={draft.wifiPassword}
          />
        {/if}
        <Field type="checkbox" label={label("wifiHidden")} bind:checked={draft.wifiHidden} />
      {:else}
        <div class="pair">
          <Field
            type="text"
            label={label("vcFirstName")}
            error={error("vcFirstName")}
            autocomplete="off"
            bind:value={draft.vcFirstName}
          />
          <Field
            type="text"
            label={label("vcLastName")}
            autocomplete="off"
            bind:value={draft.vcLastName}
          />
        </div>
        <Field
          type="text"
          label={label("vcOrganization")}
          autocomplete="off"
          bind:value={draft.vcOrganization}
        />
        <Field
          type="text"
          label={label("vcJobTitle")}
          autocomplete="off"
          bind:value={draft.vcJobTitle}
        />
        <div class="pair">
          <Field
            type="text"
            label={label("vcPhone")}
            error={error("vcPhone")}
            inputmode="tel"
            autocomplete="off"
            bind:value={draft.vcPhone}
          />
          <Field
            type="text"
            label={label("vcEmail")}
            error={error("vcEmail")}
            inputmode="email"
            autocomplete="off"
            bind:value={draft.vcEmail}
          />
        </div>
        <Field
          type="text"
          label={label("vcWebsite")}
          error={error("vcWebsite")}
          inputmode="url"
          autocomplete="off"
          bind:value={draft.vcWebsite}
        />
        <Field
          type="text"
          label={label("vcStreet")}
          autocomplete="off"
          bind:value={draft.vcStreet}
        />
        <div class="pair">
          <Field type="text" label={label("vcCity")} autocomplete="off" bind:value={draft.vcCity} />
          <Field
            type="text"
            label={label("vcRegion")}
            autocomplete="off"
            bind:value={draft.vcRegion}
          />
        </div>
        <div class="pair">
          <Field
            type="text"
            label={label("vcPostalCode")}
            autocomplete="off"
            bind:value={draft.vcPostalCode}
          />
          <Field
            type="text"
            label={label("vcCountry")}
            autocomplete="off"
            bind:value={draft.vcCountry}
          />
        </div>
        <Field type="textarea" label={label("vcNote")} rows={2} bind:value={draft.vcNote} />
      {/if}

      <details class="style" ontoggle={openStyle}>
        <summary id={`${uid}-style`}>{t("qr.style", {}, locale)}</summary>
        <!-- Colors, error correction and quiet zone are server-rendered; shapes and logo load. -->
        <div class="style-fields" role="group" aria-labelledby={`${uid}-style`}>
          <div class="pair">
            <Field
              type="color"
              label={t("qr.foreground", {}, locale)}
              bind:value={draft.foreground}
            />
            <Field
              type="color"
              label={t("qr.background", {}, locale)}
              bind:value={draft.background}
            />
          </div>
          {#if Controls}
            <Controls
              bind:draft
              {logo}
              onlogo={(image: LogoImage | null) => {
                // Committed with the logo: the High error correction it sets must reach the
                // warnings now, or the polite notes region speaks a stale warning first.
                logo = image;
                commit();
              }}
              {locale}
              {uid}
            />
          {:else if controlsFailed}
            <div class="load-failed">
              <p>{t("qr.loadFailed", {}, locale)}</p>
              <Button variant="secondary" onclick={loadControls}>{t("qr.retry", {}, locale)}</Button
              >
            </div>
          {/if}
          <Field
            type="radio"
            class="choice-grid"
            label={t("qr.ecc", {}, locale)}
            hint={t("qr.ecc.hint", {}, locale)}
            name={`${uid}-ecc`}
            options={eccOptions}
            bind:value={draft.ecc}
          />
          <Field
            type="number"
            label={t("qr.quietZone", {}, locale)}
            hint={t("qr.quietZone.hint", {}, locale)}
            inputmode="numeric"
            min={0}
            max={10}
            step={1}
            bind:value={draft.quietZone}
          />
        </div>
      </details>
    </div>

    <section class="result" aria-labelledby={`${uid}-preview`}>
      <h2 id={`${uid}-preview`}>{t("qr.preview", {}, locale)}</h2>
      <div
        class="preview"
        data-state={matrix ? "code" : "empty"}
        role={matrix ? "img" : undefined}
        aria-label={matrix ? t("qr.preview.alt", {}, locale) : undefined}
      >
        {#if layers}
          <!-- The same layers as the SVG download (renderSvg), drawn as elements, not as markup. -->
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${layers.total} ${layers.total}`}
            shape-rendering={layers.crisp ? "crispEdges" : undefined}
            aria-hidden="true"
          >
            <rect width={layers.total} height={layers.total} fill={values.background} />
            <path fill={values.foreground} d={layers.path} />
            {#if layers.logo}
              <image
                href={layers.logo.href}
                x={layers.logo.x}
                y={layers.logo.y}
                width={layers.logo.w}
                height={layers.logo.h}
              />
            {/if}
          </svg>
        {:else}
          <p>
            {t(emptyReason, {}, locale)}
          </p>
        {/if}
      </div>

      <div class="downloads">
        <Field
          type="radio"
          class="choice-grid"
          label={t("qr.pngSize", {}, locale)}
          name={`${uid}-size`}
          options={sizeOptions}
          bind:value={draft.pngSize}
        />
        <div class="buttons">
          <Button variant="primary" id={`${uid}-png`} onclick={() => download("png")}
            >{t("qr.download.png", {}, locale)}</Button
          >
          <Button variant="secondary" onclick={() => download("svg")}
            >{t("qr.download.svg", {}, locale)}</Button
          >
        </div>
      </div>

      {#if renderFailed}
        <div class="load-failed">
          <p>{t("qr.loadFailed", {}, locale)}</p>
          <Button variant="secondary" onclick={retryRender}>{t("qr.retry", {}, locale)}</Button>
        </div>
      {/if}
      <div class="notes" role="status">
        {#if notes.length > 0}
          <p class="notes-title">{t("qr.warnings", {}, locale)}</p>
          <ul>
            {#each notes as note (note)}
              <li>{t(`qr.warning.${note}` as UiKey, {}, locale)}</li>
            {/each}
          </ul>
        {/if}
      </div>
      <p class="announcer" role="status" data-announcer>{announcement}</p>
    </section>
  </div>

  <div class="actions">
    <Button variant="secondary" icon={Copy} onclick={copyLink}
      >{t("qr.copyLink", {}, locale)}</Button
    >
    <Button variant="ghost" icon={RotateCcw} onclick={reset}>{t("qr.reset", {}, locale)}</Button>
    <p class="copy-status" role="status">{copyStatus}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .generator {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .layout {
      display: grid;
      gap: var(--space-6);
      grid-template-columns: minmax(0, 1fr);
    }

    @container (min-inline-size: 44rem) {
      .layout {
        grid-template-columns: minmax(0, 1fr) minmax(0, 20rem);
        align-items: start;
      }
    }

    .inputs {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
    }

    /* Choices wrap into a grid instead of one row, so nothing overflows at 360 px; not a <select> (no native popup to style or report). */
    .generator :global(.choice-grid .choices) {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
      gap: var(--space-2) var(--space-4);
    }

    .pair {
      display: grid;
      gap: var(--space-4);
      grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    }

    .style {
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
    }

    .style summary {
      cursor: pointer;
      font-weight: var(--font-weight-medium);
    }

    .style-fields {
      display: grid;
      gap: var(--space-4);
      margin-block-start: var(--space-4);
    }

    .load-failed {
      display: grid;
      gap: var(--space-3);
      justify-items: start;
    }

    .load-failed p {
      margin: 0;
    }

    .link-issues {
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
      font-size: var(--font-size-sm);
    }

    .result {
      display: grid;
      gap: var(--space-4);
      min-inline-size: 0;
      padding: var(--space-6);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .result h2 {
      margin: 0;
    }

    /* The box keeps its size with or without a code, so a new preview never moves the page. */
    .preview {
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      inline-size: 100%;
      overflow: hidden;
      border: 1px dashed var(--hairline);
      border-radius: var(--r-control);
    }

    .preview[data-state="code"] {
      border-style: solid;
    }

    .preview :global(svg) {
      display: block;
      inline-size: 100%;
      block-size: 100%;
    }

    .preview p {
      margin: 0;
      padding: var(--space-4);
      color: var(--muted);
      text-align: center;
    }

    .downloads {
      display: grid;
      gap: var(--space-3);
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
    }

    .notes ul {
      margin: 0;
      padding-inline-start: var(--space-6);
      font-size: var(--font-size-sm);
    }

    .notes-title {
      margin: 0 0 var(--space-1);
      font-weight: var(--font-weight-medium);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .copy-status {
      font-size: var(--font-size-sm);
    }

    .announcer {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
