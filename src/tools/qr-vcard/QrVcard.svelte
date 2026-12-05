<!--
  The contact page's island: the QR generator with the vcard preset. No engine of its own.
-->
<script lang="ts">
  import { i18nConfig, type Locale } from "../../i18n";
  import QrGenerator from "../qr-generator/QrGenerator.svelte";

  interface Props {
    locale?: Locale;
  }

  let { locale = i18nConfig.defaultLocale }: Props = $props();
</script>

<QrGenerator {locale} preset="vcard" />
