// The generator's drawing code, loaded after hydration when the first code appears:
// styled shapes, the logo, the SVG and the PNG writer. The initial island draws the plain style
// from the matrix alone, so this chunk stays out of the page's initial JavaScript. It
// also registers the deferred UI strings the logo warnings use.
import "../../i18n/deferred";

export { placeLogo } from "../../lib/qr/logo";
export { pngBlob } from "../../lib/qr/png";
export { renderSvg, svgLayers } from "../../lib/qr/render-svg";
