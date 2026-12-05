<!--
  The savings goal calculator's island: the shared growth shell with this tool's fields,
  model and results (state.ts).
-->
<script lang="ts">
  import { i18nConfig, type Locale } from "../../i18n";
  import GrowthTool from "../compound-interest/GrowthTool.svelte";
  import { config } from "./state";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();
</script>

<GrowthTool {config} {locale} />
