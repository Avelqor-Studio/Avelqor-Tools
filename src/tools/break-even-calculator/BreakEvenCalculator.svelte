<!--
  The break-even calculator's island: the amounts shell (AmountsTool.svelte) with
  the break-even fields and results (break-even-tool.ts).
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { addDeferredUi, i18nConfig, type Locale, type UiStrings } from "../../i18n";
  import AmountsTool from "./AmountsTool.svelte";
  import { breakEvenConfig } from "./break-even-tool";

  interface Props {
    locale?: Locale;
    /** The page locale's strings of this tool (`localeStrings`), on pages in another locale. */
    strings?: UiStrings;
    /** Whose region picks the first currency on a page in another locale (ToolIsland.astro). */
    currencyLocale?: string;
  }

  let { locale = i18nConfig.defaultLocale, strings, currencyLocale }: Props = $props();
  // An island on a page in another locale registers the strings its page passed it before any
  // part renders, so it hydrates in that language with no English fallback.
  untrack(() => strings && addDeferredUi(locale, strings));
  const config = breakEvenConfig();
</script>

<AmountsTool {config} {locale} {currencyLocale} />
