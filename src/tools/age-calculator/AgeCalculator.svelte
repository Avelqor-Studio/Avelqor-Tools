<!--
  The age calculator's island: the date of birth and the date to count to (age-tool.ts), the age
  and its totals, the next birthday and the weekday of birth; Copy link and Reset. An empty
  "Age on" counts to today on the visitor's device, which is known only once the island mounts:
  until then the figures show a dash in the same layout. As on the QR pages, the dates reach the
  address only when the user copies the link.
-->
<script lang="ts">
  import { Copy, RotateCcw } from "lucide";
  import { onMount, untrack } from "svelte";
  import Button from "../../components/core/Button.svelte";
  import Field from "../../components/core/Field.svelte";
  import { i18nConfig, type Locale, t } from "../../i18n";
  import type { CivilDate } from "../../lib/time/date";
  import { DATE_MAX, DATE_MIN } from "../../lib/time/format";
  import { createFragmentSync } from "../../lib/url-state";
  import { type AgeDraft, codec, defaultDraft, evaluate, readFragment } from "./age-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();

  const uid = $props.id();
  const sync = createFragmentSync(codec);
  /** Shown for every figure until today's date is known. */
  const PENDING = "–";

  let draft = $state<AgeDraft>(defaultDraft());
  /** Today on the visitor's device, once mounted. */
  let today = $state<CivilDate | null>(null);
  let edited = $state(false);
  let linkIssues = $state(false);
  let copyStatus = $state("");
  /** The draft the address describes after Copy link, or null when it holds no data. */
  let linkedTo: string | null = null;
  let announcement = $state("");

  const outcome = $derived(evaluate(draft, today, locale));
  const errors = $derived(outcome.ok === false ? outcome.errors : new Map<string, string>());
  const view = $derived(outcome.ok === true ? outcome.view : null);
  const items = $derived([
    { key: "age", label: t("ag.age", {}, locale), value: view?.age, note: view?.counted },
    { key: "totalMonths", label: t("ag.totalMonths", {}, locale), value: view?.totalMonths },
    { key: "totalWeeks", label: t("ag.totalWeeks", {}, locale), value: view?.totalWeeks },
    { key: "totalDays", label: t("ag.totalDays", {}, locale), value: view?.totalDays },
    {
      key: "next",
      label: t("ag.next", {}, locale),
      value: view?.nextDate,
      note: view?.nextDetail,
    },
    { key: "born", label: t("ag.born", {}, locale), value: view?.born },
  ]);

  function localToday(now = new Date()): CivilDate {
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }

  function restore(hash: string): void {
    const { draft: state, invalid } = readFragment(hash);
    draft = state;
    linkIssues = invalid;
    linkedTo = JSON.stringify(state);
  }

  function changed(): void {
    copyStatus = "";
    edited = true;
  }

  function reset(): void {
    draft = defaultDraft();
    linkIssues = false;
    copyStatus = "";
    announcement = "";
    edited = false;
    linkedTo = null;
    sync.update(codec.defaults);
    sync.flush();
  }

  async function copyLink(): Promise<void> {
    // The one place the dates are written to the address. Invalid inputs make no link.
    if (outcome.ok === false) {
      copyStatus = t("ag.link.invalid", {}, locale);
      return;
    }
    sync.update({ birth: draft.birth, on: draft.on });
    linkedTo = JSON.stringify(draft);
    sync.flush();
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyStatus = t("ln.linkCopied", {}, locale);
    } catch {
      copyStatus = t("ln.copyFailed", {}, locale);
    }
  }

  onMount(() => {
    today = localToday();
    // A tab left open past midnight counts to the new day when it is shown again.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = localToday();
      if (today?.day !== now.day || today.month !== now.month || today.year !== now.year)
        today = now;
    };
    document.addEventListener("visibilitychange", onVisible);
    // A fragment without `=` is an in-page anchor (`#faq`), not state.
    const onHash = () => {
      if (window.location.hash.includes("=")) restore(window.location.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("visibilitychange", onVisible);
      sync.dispose();
    };
  });

  // An edit makes a link in the address stale: remove it (Copy link writes it again).
  $effect(() => {
    const now = JSON.stringify(draft);
    untrack(() => {
      if (linkedTo === null || linkedTo === now) return;
      linkedTo = null;
      copyStatus = "";
      sync.update(codec.defaults);
      sync.flush();
    });
  });

  // After an edit, the new age is announced once typing pauses.
  $effect(() => {
    const age = view?.age;
    if (!edited || !age) return;
    const timer = setTimeout(() => {
      announcement = t("ln.announce", { label: t("ag.age", {}, locale), value: age }, locale);
    }, 600);
    return () => clearTimeout(timer);
  });
</script>

<div class="calculator">
  {#if linkIssues}
    <p class="link-issues" role="status">{t("ln.linkIssues", {}, locale)}</p>
  {/if}

  <div class="inputs field-row" oninput={changed} onchange={changed}>
    <Field
      type="date"
      label={t("ag.birth", {}, locale)}
      error={errors.get("birth")}
      required
      min={DATE_MIN}
      max={DATE_MAX}
      bind:value={draft.birth}
    />
    <Field
      type="date"
      label={t("ag.on", {}, locale)}
      hint={t("ag.on.hint", {}, locale)}
      error={errors.get("on")}
      min={DATE_MIN}
      max={DATE_MAX}
      bind:value={draft.on}
    />
  </div>

  <section class="results" aria-labelledby={`${uid}-results`}>
    <h2 id={`${uid}-results`}>{t("ag.result", {}, locale)}</h2>
    {#if outcome.ok === false}
      <p class="invalid">{t("ln.invalid", {}, locale)}</p>
    {:else}
      {#if view?.birthday}
        <p class="message" data-result="birthday">{view.birthday}</p>
      {/if}
      <dl class="summary">
        {#each items as item (item.key)}
          <div class={["item", item.key === "age" && "primary"]}>
            <dt>{item.label}</dt>
            <dd class="figures" data-result={item.key}>{item.value ?? PENDING}</dd>
            {#if "note" in item}
              <dd class="note">{item.note ?? PENDING}</dd>
            {/if}
          </div>
        {/each}
      </dl>
    {/if}
  </section>
  <p class="announcer" role="status" data-announcer>{announcement}</p>

  <div class="actions">
    <Button variant="secondary" icon={Copy} onclick={copyLink}
      >{t("ln.copyLink", {}, locale)}</Button
    >
    <Button variant="ghost" icon={RotateCcw} onclick={reset}>{t("ln.reset", {}, locale)}</Button>
    <p class="copy-status" role="status">{copyStatus}</p>
  </div>
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .calculator {
      container-type: inline-size;
      display: grid;
      gap: var(--space-6);
    }

    .inputs {
      display: grid;
      gap: var(--space-4);
    }

    @container (min-inline-size: 36rem) {
      .inputs {
        grid-template-columns: 1fr 1fr;
        column-gap: var(--space-6);
        align-items: start;
      }
    }

    .link-issues {
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
      font-size: var(--font-size-sm);
    }

    .results {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--space-4);
      padding: var(--space-6);
      border: 1px solid var(--hairline);
      border-radius: var(--r-panel);
      background-color: var(--surface);
      background-image: var(--card-gradient);
    }

    .message {
      font-weight: var(--font-weight-medium);
    }

    .summary {
      display: grid;
      gap: var(--space-4);
      margin: 0;
    }

    @container (min-inline-size: 36rem) {
      .summary {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    .item {
      display: grid;
      gap: var(--space-1);
      align-content: start;
    }

    dt {
      font-weight: var(--font-weight-medium);
    }

    dd {
      margin: 0;
    }

    .note {
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-regular);
      color: var(--muted);
    }

    .figures {
      overflow-wrap: anywhere;
      font-size: var(--font-size-lg);
      font-weight: var(--font-weight-bold);
    }

    /* The key result: text color, heavier than the others. */
    .primary .figures {
      font-weight: var(--font-weight-extrabold);
    }

    .invalid {
      color: var(--muted);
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
