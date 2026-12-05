<!--
  The image converter hub's island: the converter with the hub preset.
-->
<script lang="ts">
  import { i18nConfig, type Locale } from "../../i18n";
  import Converter from "./Converter.svelte";
  import type { PresetId } from "./presets";

  interface Props {
    locale?: Locale;
    /** Live converter pages by id, for wrong-input links. */
    links?: Readonly<Partial<Record<PresetId, string>>>;
  }

  let { locale = i18nConfig.defaultLocale, links = {} }: Props = $props();
</script>

<Converter preset="image-converter" {locale} {links} />
