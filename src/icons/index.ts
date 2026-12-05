// Avelqor UI icons: the supplied 24 px set (RULES.md, icons.json), copied
// byte for byte into ./svg/ after the conformance check. Each icon is a named export, so a page or
// island bundles only the icons it imports. `mirrorInRtl` comes from icons.json (index.test.ts
// keeps them equal): only forward arrows and chevrons mirror. Render with Icon.svelte.
// Not imported: `alert` (off the 0.5 grid RULES.md requires) and `education` (not a category).
import appsSvg from "./svg/apps.svg?raw";
import arrowForwardSvg from "./svg/arrow-forward.svg?raw";
import calculatorSvg from "./svg/calculator.svg?raw";
import calendarSvg from "./svg/calendar.svg?raw";
import checkSvg from "./svg/check.svg?raw";
import chevronDownSvg from "./svg/chevron-down.svg?raw";
import chevronForwardSvg from "./svg/chevron-forward.svg?raw";
import closeSvg from "./svg/close.svg?raw";
import copySvg from "./svg/copy.svg?raw";
import downloadSvg from "./svg/download.svg?raw";
import exifRemoveSvg from "./svg/exif-remove.svg?raw";
import externalLinkSvg from "./svg/external-link.svg?raw";
import financeSvg from "./svg/finance.svg?raw";
import imageSvg from "./svg/image.svg?raw";
import infoSvg from "./svg/info.svg?raw";
import languageSvg from "./svg/language.svg?raw";
import loaderSvg from "./svg/loader.svg?raw";
import menuSvg from "./svg/menu.svg?raw";
import percentSvg from "./svg/percent.svg?raw";
import plusSvg from "./svg/plus.svg?raw";
import qrSvg from "./svg/qr.svg?raw";
import themeDarkSvg from "./svg/theme-dark.svg?raw";
import themeLightSvg from "./svg/theme-light.svg?raw";
import themeSystemSvg from "./svg/theme-system.svg?raw";
import uploadSvg from "./svg/upload.svg?raw";

export interface UiIcon {
  readonly name: string;
  /** The icon's child elements, exactly as supplied. */
  readonly body: string;
  /** Mirrored by CSS on right-to-left pages (icons.json). */
  readonly mirrorInRtl: boolean;
}

/** The supplied file's children: the root <svg> carries the shared stroke settings. */
const icon = (name: string, svg: string, mirrorInRtl = false): UiIcon => ({
  name,
  body: svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, ""),
  mirrorInRtl,
});

/** @public */
export const apps = /* @__PURE__ */ icon("apps", appsSvg);
/** @public */
export const arrowForward = /* @__PURE__ */ icon("arrow-forward", arrowForwardSvg, true);
/** @public */
export const calculator = /* @__PURE__ */ icon("calculator", calculatorSvg);
/** @public */
export const calendar = /* @__PURE__ */ icon("calendar", calendarSvg);
/** @public */
export const check = /* @__PURE__ */ icon("check", checkSvg);
/** @public */
export const chevronDown = /* @__PURE__ */ icon("chevron-down", chevronDownSvg);
/** @public */
export const chevronForward = /* @__PURE__ */ icon("chevron-forward", chevronForwardSvg, true);
/** @public */
export const close = /* @__PURE__ */ icon("close", closeSvg);
/** @public */
export const copy = /* @__PURE__ */ icon("copy", copySvg);
/** @public */
export const download = /* @__PURE__ */ icon("download", downloadSvg);
/** @public */
export const exifRemove = /* @__PURE__ */ icon("exif-remove", exifRemoveSvg);
/** @public */
export const externalLink = /* @__PURE__ */ icon("external-link", externalLinkSvg);
/** @public */
export const finance = /* @__PURE__ */ icon("finance", financeSvg);
/** @public */
export const image = /* @__PURE__ */ icon("image", imageSvg);
/** @public */
export const info = /* @__PURE__ */ icon("info", infoSvg);
/** @public */
export const language = /* @__PURE__ */ icon("language", languageSvg);
/** @public */
export const loader = /* @__PURE__ */ icon("loader", loaderSvg);
/** @public */
export const menu = /* @__PURE__ */ icon("menu", menuSvg);
/** @public */
export const percent = /* @__PURE__ */ icon("percent", percentSvg);
/** @public */
export const plus = /* @__PURE__ */ icon("plus", plusSvg);
/** @public */
export const qr = /* @__PURE__ */ icon("qr", qrSvg);
/** @public */
export const themeDark = /* @__PURE__ */ icon("theme-dark", themeDarkSvg);
/** @public */
export const themeLight = /* @__PURE__ */ icon("theme-light", themeLightSvg);
/** @public */
export const themeSystem = /* @__PURE__ */ icon("theme-system", themeSystemSvg);
/** @public */
export const upload = /* @__PURE__ */ icon("upload", uploadSvg);
