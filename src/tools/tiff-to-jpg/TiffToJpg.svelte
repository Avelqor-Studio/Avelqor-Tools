<!--
  The TIFF to JPG page's island: the image converter with this page's preset.
-->
<script lang="ts">
  import { i18nConfig, type Locale } from "../../i18n";
  import Converter from "../image-converter/Converter.svelte";
  import type { PresetId } from "../image-converter/presets";

  interface Props {
    locale?: Locale;
    /** Live converter pages by id, for wrong-input links. */
    links?: Readonly<Partial<Record<PresetId, string>>>;
  }

  let { locale = i18nConfig.defaultLocale, links = {} }: Props = $props();
</script>

<Converter preset="tiff-to-jpg" {locale} {links} />
