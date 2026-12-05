// The style and logo choices as plain values. Kept apart from styles.ts and
// logo.ts so the island's state and share link can name them without loading the drawing code,
// which is fetched only when a styled code or a logo needs it.

export const MODULE_STYLES = ["square", "rounded", "dots"] as const;
export const FINDER_STYLES = ["square", "rounded", "circle"] as const;
export type ModuleStyle = (typeof MODULE_STYLES)[number];
export type FinderStyle = (typeof FINDER_STYLES)[number];

export interface QrStyle {
  readonly module: ModuleStyle;
  readonly finderOuter: FinderStyle;
  readonly finderInner: FinderStyle;
}

export const SQUARE_STYLE: QrStyle = {
  module: "square",
  finderOuter: "square",
  finderInner: "square",
};

/** True for the plain style: one path of square runs, a 1-bit PNG. */
export const isSquare = (style: QrStyle): boolean =>
  style.module === "square" && style.finderOuter === "square" && style.finderInner === "square";

/**
 * Finder pairs the island offers: a ring and a center of the same shape. A decoder checks a
 * finder's 1:1:3:1:1 proportion on the diagonal too (jsQR and ZXing both do), and only a ring and
 * center of one shape keep it there. Mixed pairs scanned without a logo but failed jsQR at 512 px
 * and up with dots or with a logo, so they are drawn by styles.ts but not offered.
 */
export const finderPairAllowed = (outer: FinderStyle, inner: FinderStyle): boolean =>
  outer === inner;

/** The style with a pair that is not offered given the ring's own shape for its center. */
export const allowedStyle = (style: QrStyle): QrStyle =>
  finderPairAllowed(style.finderOuter, style.finderInner)
    ? style
    : { ...style, finderInner: style.finderOuter };

export const LOGO_SIZES = ["small", "medium", "large"] as const;
export type LogoSize = (typeof LOGO_SIZES)[number];
