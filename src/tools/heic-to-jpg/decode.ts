// The primary image of a HEIC file through libheif-js (LGPL-3.0). Only the parts of
// its Emscripten module we call are typed here. Decoding applies the `irot`/`imir` transforms and
// grids, so pixels come out upright; Exif Orientation is ignored, as HEIF requires.
import { type Failure, failure, type Outcome } from "../../lib/worker/protocol";
import type { ColourProfile } from "./colour";

/** An Embind enum value: compare by identity with the module's own constants. */
type EmbindEnum = object;

interface HeifError {
  readonly code: EmbindEnum;
  readonly message: string;
}

/** An Embind-wrapped `heif_image_handle*`; `$$.ptr` is the raw pointer the C API takes. */
interface Handle {
  readonly $$: { readonly ptr: number };
}

interface DecodedImage {
  readonly image: object;
  readonly channels: readonly {
    readonly id: EmbindEnum;
    readonly width: number;
    readonly height: number;
    readonly stride: number;
    /** A view into the WASM heap, valid until the image is released or memory grows. */
    readonly data: Uint8Array;
  }[];
}

/** The libheif-js WASM module (`libheif-js/libheif-wasm/libheif.js`), as far as we use it. */
export interface Libheif {
  heif_context_alloc(): object;
  heif_context_free(context: object): void;
  heif_context_read_from_memory(context: object, bytes: Uint8Array): HeifError;
  heif_context_get_number_of_top_level_images(context: object): number;
  heif_js_context_get_primary_image_handle(context: object): Handle | HeifError;
  heif_image_handle_get_width(handle: Handle): number;
  heif_image_handle_get_height(handle: Handle): number;
  heif_image_handle_has_alpha_channel(handle: Handle): number;
  heif_image_handle_is_premultiplied_alpha(handle: Handle): number;
  heif_image_handle_release(handle: Handle): void;
  heif_js_decode_image2(
    handle: Handle,
    space: EmbindEnum,
    chroma: EmbindEnum,
  ): DecodedImage | HeifError;
  heif_image_release(image: object): void;
  readonly heif_error_code: {
    readonly heif_error_Ok: EmbindEnum;
    readonly heif_error_Memory_allocation_error: EmbindEnum;
  };
  readonly heif_colorspace: { readonly heif_colorspace_RGB: EmbindEnum };
  readonly heif_chroma: { readonly heif_chroma_interleaved_RGBA: EmbindEnum };
  readonly heif_channel: { readonly heif_channel_interleaved: EmbindEnum };
  _malloc(bytes: number): number;
  _free(pointer: number): void;
  _heif_image_handle_get_nclx_color_profile(error: number, handle: number, out: number): void;
  _heif_nclx_color_profile_free(profile: number): void;
  _heif_image_handle_get_raw_color_profile_size(handle: number): number;
  _heif_image_handle_get_raw_color_profile(error: number, handle: number, out: number): void;
  // Heap views: read them from the module each time, memory growth replaces them.
  readonly HEAPU8: Uint8Array;
  readonly HEAP32: Int32Array;
  readonly HEAPU32: Uint32Array;
}

export type DecodeCode = "damaged";

/** The primary image of an opened file: its size and colour, decoded on demand. */
export interface PrimaryImage {
  /** Upright size (after `irot`), known before decoding. */
  readonly width: number;
  readonly height: number;
  /** Top-level images in the file; more than one for a burst or collection. */
  readonly images: number;
  readonly alpha: boolean;
  readonly premultiplied: boolean;
  readonly colour: ColourProfile;
  /** Straight or premultiplied RGBA (see `premultiplied`), 8 bits per channel. */
  decode(): Outcome<Uint8ClampedArray<ArrayBuffer>, DecodeCode>;
  /** Releases the handle and the libheif context. Safe to call twice. */
  close(): void;
}

const isError = (value: object): value is HeifError => "code" in value;

function decodeFailure(lib: Libheif, error: HeifError): Failure<DecodeCode> {
  return error.code === lib.heif_error_code.heif_error_Memory_allocation_error
    ? failure<DecodeCode>("out-of-memory", error.message.trim())
    : failure("damaged", error.message.trim());
}

/** `struct heif_error` is 12 bytes (code, subcode, message pointer); `code` first, 0 = Ok. */
const ERROR_BYTES = 16;

// struct heif_color_profile_nclx (libheif heif_color.h): uint8 version, then the enums
// color_primaries, transfer_characteristics, matrix_coefficients as 32-bit ints at 4, 8, 12.
function readNclx(lib: Libheif, handle: number): ColourProfile["nclx"] {
  const error = lib._malloc(ERROR_BYTES);
  const out = lib._malloc(4);
  try {
    lib._heif_image_handle_get_nclx_color_profile(error, handle, out);
    if (lib.HEAP32[error >> 2] !== 0) return null;
    const profile = lib.HEAPU32[out >> 2] ?? 0;
    const nclx = {
      primaries: lib.HEAP32[(profile + 4) >> 2] ?? 2,
      transfer: lib.HEAP32[(profile + 8) >> 2] ?? 2,
    };
    lib._heif_nclx_color_profile_free(profile);
    return nclx;
  } finally {
    lib._free(error);
    lib._free(out);
  }
}

function readIcc(lib: Libheif, handle: number): Uint8Array | null {
  const size = lib._heif_image_handle_get_raw_color_profile_size(handle);
  if (size === 0) return null;
  const error = lib._malloc(ERROR_BYTES);
  const out = lib._malloc(size);
  try {
    lib._heif_image_handle_get_raw_color_profile(error, handle, out);
    return lib.HEAP32[error >> 2] === 0 ? lib.HEAPU8.slice(out, out + size) : null;
  } finally {
    lib._free(error);
    lib._free(out);
  }
}

function decodeRgba(
  lib: Libheif,
  handle: Handle,
  width: number,
  height: number,
): Outcome<Uint8ClampedArray<ArrayBuffer>, DecodeCode> {
  const decoded = lib.heif_js_decode_image2(
    handle,
    lib.heif_colorspace.heif_colorspace_RGB,
    lib.heif_chroma.heif_chroma_interleaved_RGBA,
  );
  if (isError(decoded)) return decodeFailure(lib, decoded);
  try {
    const plane = decoded.channels.find((c) => c.id === lib.heif_channel.heif_channel_interleaved);
    if (!plane || plane.width !== width || plane.height !== height)
      return failure("damaged", "decoded image has an unexpected size");
    const row = width * 4;
    const rgba = new Uint8ClampedArray(row * height);
    if (plane.stride === row) rgba.set(plane.data.subarray(0, row * height));
    else
      for (let y = 0; y < height; y++)
        rgba.set(plane.data.subarray(y * plane.stride, y * plane.stride + row), y * row);
    return { ok: true, value: rgba };
  } finally {
    lib.heif_image_release(decoded.image);
  }
}

/** Opens `bytes` and finds the primary image (never simply the first: bursts differ). */
export function openPrimary(lib: Libheif, bytes: Uint8Array): Outcome<PrimaryImage, DecodeCode> {
  const context = lib.heif_context_alloc();
  let handle: Handle | null = null;
  let closed = false;
  const closeOnce = () => {
    if (closed) return;
    closed = true;
    if (handle) lib.heif_image_handle_release(handle);
    lib.heif_context_free(context);
  };
  try {
    const read = lib.heif_context_read_from_memory(context, bytes);
    if (read.code !== lib.heif_error_code.heif_error_Ok) {
      closeOnce();
      return decodeFailure(lib, read);
    }
    const primary = lib.heif_js_context_get_primary_image_handle(context);
    if (isError(primary)) {
      closeOnce();
      return decodeFailure(lib, primary);
    }
    handle = primary;
    const width = lib.heif_image_handle_get_width(primary);
    const height = lib.heif_image_handle_get_height(primary);
    const pointer = primary.$$.ptr;
    return {
      ok: true,
      value: {
        width,
        height,
        images: lib.heif_context_get_number_of_top_level_images(context),
        alpha: lib.heif_image_handle_has_alpha_channel(primary) !== 0,
        premultiplied: lib.heif_image_handle_is_premultiplied_alpha(primary) !== 0,
        colour: { icc: readIcc(lib, pointer), nclx: readNclx(lib, pointer) },
        decode: () => decodeRgba(lib, primary, width, height),
        close: closeOnce,
      },
    };
  } catch (error) {
    closeOnce();
    throw error;
  }
}
