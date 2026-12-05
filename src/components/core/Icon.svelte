<!--
  Inline icon: an Avelqor UI icon from src/icons (`import { check } from "../../icons"`) or, where
  the supplied set has none, a Lucide icon (`import { Lock } from "lucide"`). Only the icons a page
  imports are bundled. Renders static SVG from .astro (no hydration, no client JS) and works
  unchanged inside Svelte islands. Icons with `mirrorInRtl` (forward arrows and chevrons) mirror on
  right-to-left pages; no other icon ever does.
-->
<script lang="ts">
  import { type AnyIcon, iconBody, iconMirrors, iconStrokeWidth } from "./icon";

  interface Props {
    icon: AnyIcon;
    /** Width and height: a number in px or a CSS length such as "1em". */
    size?: number | string;
    /** Accessible name. Without it the icon is decorative and hidden from assistive tech. */
    label?: string;
    class?: string;
  }

  let { icon, size = 24, label, class: className }: Props = $props();

  const body = $derived(iconBody(icon));
  const classes = $derived(
    [className, iconMirrors(icon) && "icon-mirror"].filter(Boolean).join(" ") || undefined,
  );
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={iconStrokeWidth(icon)}
  stroke-linecap="round"
  stroke-linejoin="round"
  class={classes}
  focusable="false"
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : "true"}
>
  <!-- Safe: body is built only from the supplied icon files or constant Lucide data. -->
  {@html body}
</svg>
