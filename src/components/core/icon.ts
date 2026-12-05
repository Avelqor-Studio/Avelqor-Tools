// Inner markup of an inline icon, shared by Icon.svelte and Dropzone.svelte. Two kinds: the
// Avelqor UI icons (src/icons, stroke 1.5) and Lucide icons, still the fallback where
// the supplied set has no icon (stroke 2).
import type { IconNode } from "lucide";
import type { UiIcon } from "../../icons";

export type AnyIcon = IconNode | UiIcon;

const escapeAttr = (value: unknown): string =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const isUiIcon = (icon: AnyIcon): icon is UiIcon => !Array.isArray(icon);

/** The icon's child elements as SVG markup (Lucide attribute values escaped). */
export const iconBody = (icon: AnyIcon): string =>
  isUiIcon(icon)
    ? icon.body
    : icon
        .map(
          ([tag, attrs]) =>
            `<${tag}${Object.entries(attrs)
              .map(([name, value]) => ` ${name}="${escapeAttr(value)}"`)
              .join("")}/>`,
        )
        .join("");

/** Stroke width of the icon's own set: 1.5 for Avelqor icons (RULES.md), 2 for Lucide. */
export const iconStrokeWidth = (icon: AnyIcon): number => (isUiIcon(icon) ? 1.5 : 2);

/** Whether the icon mirrors on right-to-left pages (icons.json `mirrorInRtl`). */
export const iconMirrors = (icon: AnyIcon): boolean => isUiIcon(icon) && icon.mirrorInRtl;
