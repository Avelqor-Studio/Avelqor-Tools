<!--
  The overtime calculator's island: the amounts shell (../break-even-calculator/AmountsTool.svelte)
  with the overtime fields and results (overtime-tool.ts).
-->
<script lang="ts">
  import { i18nConfig, type Locale } from "../../i18n";
  import AmountsTool from "../break-even-calculator/AmountsTool.svelte";
  import { overtimeConfig } from "./overtime-tool";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();
  const config = overtimeConfig();
</script>

<AmountsTool {config} {locale} />
