<!--
  The profit margin calculator's island: the shared pricing shell with the margin basis
  (pricing-tool.ts).
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { addDeferredUi, i18nConfig, type Locale, type UiStrings } from "../../i18n";
  import PricingTool from "./PricingTool.svelte";
  import { pricingConfig } from "./pricing-tool";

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
  const config = pricingConfig("margin");
</script>

<PricingTool {config} {locale} {currencyLocale} />
