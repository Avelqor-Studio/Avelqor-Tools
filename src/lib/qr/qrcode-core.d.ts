// `qrcode`'s matrix builder alone. The package's browser entry also pulls in its canvas and SVG
// renderers, which we do not use (the matrix comes from `create()`, rendering is ours),
// so the core module is imported directly.
declare module "qrcode/lib/core/qrcode.js" {
  export interface QrCodeResult {
    readonly modules: {
      readonly size: number;
      readonly data: ArrayLike<number>;
      /** 1 where the module belongs to a function pattern (read by the tests only). */
      readonly reservedBit: ArrayLike<number>;
    };
    readonly version: number;
    readonly errorCorrectionLevel: { readonly bit: number };
  }

  export function create(
    text: string,
    options?: { errorCorrectionLevel?: "L" | "M" | "Q" | "H"; version?: number },
  ): QrCodeResult;
}
