// Test only: the real pako inflate, which tiff.test.ts compares with the shim.
declare module "pako/lib/inflate.js" {
  export function inflateRaw(data: Uint8Array): Uint8Array;
}
