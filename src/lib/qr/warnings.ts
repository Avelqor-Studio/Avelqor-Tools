// Rule-based scannability warnings: shown before download, never
// blocking. Pure functions of the colors, the quiet zone, the matrix and where the logo went
// (logo.ts places it; this module only reads the result, so it does not load the logo code).
import type { QrMatrix } from "./matrix";

export type QrWarning =
  | "lowContrast"
  | "inverted"
  | "quietZone"
  | "dense"
  | "logoCoverage"
  | "logoReduced"
  | "logoNoRoom"
  | "logoNoBudget"
  | "logoCorners";

/** What logo.ts's placeLogo returned, if a logo was added. */
export type LogoResult =
  | { readonly ok: true; readonly coverage: number; readonly reduced: boolean }
  | { readonly ok: false; readonly reason: "noRoom" | "noBudget" };

/** Below this foreground to background ratio phone cameras start to miss modules. */
const MIN_CONTRAST = 4;
/** The standard asks for four light modules around the code. */
const MIN_QUIET_ZONE = 4;
/** From this version on the modules get small; a small print or a distant scan can fail. */
const DENSE_VERSION = 25;
/**
 * Above this share of a block's correction budget spent on the logo, a test scan is advised. The
 * logo never takes more than logo.ts's MAX_SHARE (0.5), so this warning sits between the two.
 */
export const SAFE_SHARE = 0.35;

function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio between two `#rrggbb` colors, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

export function warnings(
  matrix: QrMatrix,
  foreground: string,
  background: string,
  quietZone: number,
  logo: LogoResult | null = null,
  roundCorners = false,
): QrWarning[] {
  const found: QrWarning[] = [];
  if (luminance(foreground) > luminance(background)) found.push("inverted");
  else if (contrastRatio(foreground, background) < MIN_CONTRAST) found.push("lowContrast");
  if (quietZone < MIN_QUIET_ZONE) found.push("quietZone");
  if (matrix.version >= DENSE_VERSION) found.push("dense");
  if (logo && !logo.ok) found.push(logo.reason === "noRoom" ? "logoNoRoom" : "logoNoBudget");
  if (logo?.ok && logo.coverage > SAFE_SHARE) found.push("logoCoverage");
  if (logo?.ok && logo.reduced) found.push("logoReduced");
  // Round finders with a busy logo were the one case jsQR missed in testing.
  if (logo?.ok && roundCorners) found.push("logoCorners");
  return found;
}
