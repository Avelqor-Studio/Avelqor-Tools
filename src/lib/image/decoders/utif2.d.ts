// The part of utif2 4.1.0 (photopea/UTIF.js, MIT) the TIFF decoder uses; the package has no types.
declare module "utif2" {
  /** One image file directory: tags as `t<number>` arrays, plus what decodeImage fills in. */
  export interface Ifd {
    readonly [tag: `t${number}`]: readonly (number | string)[] | undefined;
    width?: number;
    height?: number;
    data?: Uint8Array;
  }

  interface Utif {
    decode(buffer: ArrayBuffer, options?: { parseMN?: boolean; debug?: boolean }): Ifd[];
    decodeImage(buffer: ArrayBuffer, ifd: Ifd, ifds: Ifd[]): void;
    toRGBA8(ifd: Ifd): Uint8Array;
  }

  const UTIF: Utif;
  export default UTIF;
}
