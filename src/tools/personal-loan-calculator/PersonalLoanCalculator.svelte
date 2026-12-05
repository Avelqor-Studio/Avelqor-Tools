<!--
  The personal loan calculator's island: the shared loan shell with this tool's fields,
  model and results (state.ts).
-->
<script lang="ts">
  import { i18nConfig, type Locale } from "../../i18n";
  import LoanTool from "../loan-calculator/LoanTool.svelte";
  import { config } from "./state";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();
</script>

<LoanTool {config} {locale} />
